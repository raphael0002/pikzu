import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaClient } from '@pikzu/db';
import type { AuthUser } from '../identity/decorators.js';

/** Blocking hides the other user's listings and stops orders and chat between the two. */
@Injectable()
export class BlockService {
  constructor(private readonly db: PrismaClient) {}

  async block(user: AuthUser, targetUserId: string): Promise<void> {
    if (targetUserId === user.id)
      throw new BadRequestException({ message: 'You cannot block yourself', code: 'SELF_BLOCK' });
    await this.db.block.createMany({
      data: [{ blockerUserId: user.id, blockedUserId: targetUserId }],
      skipDuplicates: true,
    });
  }

  async unblock(user: AuthUser, targetUserId: string): Promise<void> {
    await this.db.block.deleteMany({ where: { blockerUserId: user.id, blockedUserId: targetUserId } });
  }

  async list(user: AuthUser) {
    const blocks = await this.db.block.findMany({
      where: { blockerUserId: user.id },
      orderBy: { createdAt: 'desc' },
    });
    const users = await this.db.user.findMany({
      where: { id: { in: blocks.map((b) => b.blockedUserId) } },
      select: { id: true, name: true },
    });
    const names = new Map(users.map((u) => [u.id, u.name]));
    return blocks.map((b) => ({
      userId: b.blockedUserId,
      name: names.get(b.blockedUserId) ?? null,
      blockedAt: b.createdAt,
    }));
  }

  /** True when either user blocked the other. */
  async between(a: string, b: string): Promise<boolean> {
    const found = await this.db.block.findFirst({
      where: {
        OR: [
          { blockerUserId: a, blockedUserId: b },
          { blockerUserId: b, blockedUserId: a },
        ],
      },
      select: { blockerUserId: true },
    });
    return Boolean(found);
  }
}
