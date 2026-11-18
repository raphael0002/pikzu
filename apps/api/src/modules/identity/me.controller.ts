import { Body, Controller, Get, HttpCode, Ip, Patch, Post } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { AccountDeletion, DELETION_GRACE_DAYS } from './account-deletion.service.js';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { CloudinaryImages } from '../../platform/storage/cloudinary-images.js';
import { ApiTags } from '@nestjs/swagger';
import { PrismaClient } from '@pikzu/db';
import { AllowPendingDeletion, CurrentUser, type AuthUser } from './decorators.js';

class DeleteAccountDto extends createZodDto(
  z.object({ password: z.string().max(128).optional(), confirm: z.string().max(20) }),
) {}

class UpdateMeDto extends createZodDto(
  z.object({ name: z.string().trim().min(2).max(60).optional(), image: z.url().nullable().optional() }),
) {}

@ApiTags('identity')
@Controller('me')
export class MeController {
  constructor(
    private readonly db: PrismaClient,
    private readonly deletion: AccountDeletion,
    private readonly images: CloudinaryImages,
  ) {}

  /** Profile photo (uploaded through /media/images/sign with purpose "avatar"); null removes it. */
  @Patch()
  async update(@CurrentUser() user: AuthUser, @Body() dto: UpdateMeDto) {
    if (dto.image) this.images.assertOwned([dto.image], user.id, 'avatar');
    if (dto.image !== undefined || dto.name !== undefined) {
      await this.db.user.update({
        where: { id: user.id },
        data: {
          ...(dto.image !== undefined ? { image: dto.image } : {}),
          ...(dto.name !== undefined ? { name: dto.name } : {}),
        },
      });
    }
    const fresh = await this.db.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { id: true, name: true, image: true },
    });
    return fresh;
  }

  /** Asks to delete the account: 30 days to change your mind, then it's anonymised. */
  @Post('delete')
  @HttpCode(200)
  @RouteConfig({ rateLimit: { max: 5, timeWindow: '10 minutes' } })
  requestDeletion(@CurrentUser() user: AuthUser, @Body() dto: DeleteAccountDto, @Ip() ip: string) {
    return this.deletion.request(user, dto, ip);
  }

  /** Cancels a requested deletion (allowed while the account is pending deletion). */
  @Post('reactivate')
  @HttpCode(200)
  @AllowPendingDeletion()
  reactivate(@CurrentUser() user: AuthUser, @Ip() ip: string) {
    return this.deletion.reactivate(user, ip);
  }

  /** The signed-in user with buyer reputation and seller profile (if any). */
  @Get()
  @AllowPendingDeletion()
  async me(@CurrentUser() user: AuthUser) {
    const [profile, buyer, seller] = await Promise.all([
      // The session's user is cached; name and photo can change, so read them fresh.
      this.db.user.findUnique({ where: { id: user.id }, select: { name: true, image: true } }),
      this.db.buyerProfile.findUnique({ where: { userId: user.id } }),
      this.db.seller.findUnique({
        where: { userId: user.id },
        select: {
          id: true,
          handle: true,
          displayName: true,
          avatarUrl: true,
          type: true,
          kycStatus: true,
          isPro: true,
          trustScore: true,
        },
      }),
    ]);
    const { deletionRequestedAt, ...publicUser } = user;
    return {
      ...publicUser,
      hasPassword: await this.deletion.hasPassword(user.id),
      /** When a requested deletion becomes final (null when none is pending). */
      deletionScheduledFor: deletionRequestedAt
        ? new Date(deletionRequestedAt.getTime() + DELETION_GRACE_DAYS * 86_400_000)
        : null,
      name: profile?.name ?? user.name,
      image: profile?.image ?? null,
      buyer: {
        codEligible: buyer?.codEligible ?? true,
        trustScore: buyer?.trustScore ?? 50,
        completedOrders: buyer?.completedOrders ?? 0,
      },
      seller,
    };
  }
}
