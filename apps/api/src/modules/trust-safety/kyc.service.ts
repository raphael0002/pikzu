import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@pikzu/db';
import { AuditService } from '../../platform/audit/audit.service.js';
import { FieldCipher } from '../../platform/crypto/field-cipher.js';
import { Outbox } from '../../platform/outbox/outbox.js';
import { StorageService } from '../../platform/storage/storage.service.js';
import type { AuthUser } from '../identity/decorators.js';

export const KYC_DECIDED = 'kyc.decided';

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

export interface KycInput {
  legalName: string;
  idType: 'citizenship' | 'national_id' | 'passport' | 'driving_license';
  idNumber: string;
  documentKeys: string[];
}

/** Identity verification for sellers (verified badge, devices over Rs 15,000, faster payouts). */
@Injectable()
export class KycService {
  constructor(
    private readonly db: PrismaClient,
    private readonly storage: StorageService,
    private readonly cipher: FieldCipher,
    private readonly outbox: Outbox,
    private readonly audit: AuditService,
  ) {}

  /** Documents go to the private bucket under the user's own prefix. */
  async uploadUrl(user: AuthUser, contentType: string) {
    const key = `kyc/${user.id}/${randomUUID()}.${EXTENSIONS[contentType]}`;
    return {
      key,
      uploadUrl: await this.storage.presignUpload(key, contentType, 15 * 60),
      method: 'PUT' as const,
      headers: { 'content-type': contentType },
    };
  }

  async submit(user: AuthUser, input: KycInput) {
    // Exactly the keys uploadUrl hands out: kyc/<user>/<uuid>.<ext>.
    const own = new RegExp(
      `^kyc/${user.id.replace(/[^A-Za-z0-9_-]/g, '')}/[0-9a-f-]{36}\\.(jpg|png|webp|pdf)$`,
    );
    if (!input.documentKeys.every((key) => own.test(key))) {
      throw new BadRequestException({ message: 'Unknown document', code: 'DOCUMENT_INVALID' });
    }
    const pending = await this.db.kycSubmission.findFirst({ where: { userId: user.id, status: 'pending' } });
    if (pending)
      throw new ConflictException({
        message: 'Your documents are already under review',
        code: 'KYC_PENDING',
      });

    const submission = await this.db.$transaction(async (tx) => {
      const created = await tx.kycSubmission.create({
        data: {
          userId: user.id,
          legalNameEnc: this.cipher.encrypt(input.legalName, 'kyc.legal_name'),
          idType: input.idType,
          idNumberEnc: this.cipher.encrypt(input.idNumber, 'kyc.id_number'),
          documentKeys: input.documentKeys,
        },
      });
      await tx.seller.updateMany({
        where: { userId: user.id, kycStatus: { not: 'verified' } },
        data: { kycStatus: 'pending' },
      });
      return created;
    });
    return { id: submission.id, status: submission.status };
  }

  async status(user: AuthUser) {
    const latest = await this.db.kycSubmission.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    });
    return latest
      ? {
          status: latest.status,
          submittedAt: latest.createdAt,
          note: latest.status === 'rejected' ? latest.note : null,
        }
      : { status: 'none' as const };
  }

  async queue() {
    const rows = await this.db.kycSubmission.findMany({
      where: { status: 'pending' },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    return Promise.all(
      rows.map(async (r) => ({
        id: r.id,
        userId: r.userId,
        legalName: this.cipher.decrypt(r.legalNameEnc, 'kyc.legal_name'),
        idType: r.idType,
        idNumber: this.cipher.decrypt(r.idNumberEnc, 'kyc.id_number'),
        // One unreadable document never breaks the whole queue.
        documents: (
          await Promise.all(
            r.documentKeys.map((key) => this.storage.presignPrivateDownload(key, 600).catch(() => null)),
          )
        ).filter((url): url is string => url !== null),
        submittedAt: r.createdAt,
      })),
    );
  }

  async decide(
    staff: AuthUser,
    submissionId: string,
    decision: 'approve' | 'reject',
    note: string | undefined,
    ip?: string,
  ) {
    const submission = await this.db.kycSubmission.findUnique({ where: { id: submissionId } });
    if (!submission) throw new NotFoundException();
    if (submission.status !== 'pending')
      throw new ConflictException({ message: 'Already reviewed', code: 'KYC_DECIDED' });
    const status = decision === 'approve' ? 'verified' : 'rejected';

    await this.db.$transaction(async (tx) => {
      await tx.kycSubmission.update({
        where: { id: submissionId },
        data: { status, reviewedByUserId: staff.id, reviewedAt: new Date(), note: note ?? null },
      });
      const seller = await tx.seller.findUnique({
        where: { userId: submission.userId },
        select: { id: true },
      });
      if (seller) {
        await tx.seller.update({
          where: { id: seller.id },
          data: { kycStatus: status, kycLevel: status === 'verified' ? 2 : 0 },
        });
        await this.outbox.publish(tx, KYC_DECIDED, seller.id, { sellerId: seller.id, status });
      }
      await this.audit.record(
        {
          actorUserId: staff.id,
          action: `kyc.${decision}`,
          targetType: 'user',
          targetId: submission.userId,
          metadata: { submissionId, note },
          ...(ip ? { ip } : {}),
        },
        tx,
      );
    });
    return { id: submissionId, status };
  }
}
