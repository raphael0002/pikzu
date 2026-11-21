import { SettingsService } from '../../platform/settings/settings.service.js';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { formatNpr } from '@pikzu/contracts';
import { priceNow } from '../catalog/deals.js';
import { PrismaClient, type Offer } from '@pikzu/db';
import type { AuthUser } from '../identity/decorators.js';
import { ConversationService } from './conversation.service.js';

const OFFER_TTL_MS = 24 * 3_600_000;
/** Offers below this share of the asking price are rejected as spam/lowballing. */
const MIN_OFFER_RATIO = 0.3;

/** Make-an-offer and bundles: bargaining stays in the app, so protection still applies. */
@Injectable()
export class OfferService {
  constructor(
    private readonly db: PrismaClient,
    private readonly conversations: ConversationService,
    private readonly settings: SettingsService,
  ) {}

  async create(
    buyer: AuthUser,
    conversationId: string,
    input: { listingIds: string[]; amountPaisa: number },
  ) {
    await this.settings.assertOn('offers');
    const conversation = await this.conversations.participant(buyer, conversationId);
    if (conversation.buyerUserId !== buyer.id)
      throw new ForbiddenException({ message: 'Only buyers make offers', code: 'NOT_BUYER' });
    const listings = await this.db.listing.findMany({
      where: { id: { in: input.listingIds }, sellerId: conversation.sellerId, status: 'active' },
      select: { pricePaisa: true, salePricePaisa: true, saleEndsAt: true, negotiable: true },
    });
    if (listings.some((l) => !l.negotiable)) {
      throw new UnprocessableEntityException({
        message: 'This seller has a fixed price on this item',
        code: 'NOT_NEGOTIABLE',
      });
    }
    if (listings.length !== input.listingIds.length) {
      throw new UnprocessableEntityException({
        message: 'Offers can bundle active items from this shop only',
        code: 'BAD_BUNDLE',
      });
    }
    // What the items cost right now: during a sale, an offer must beat the sale price.
    const asking = listings.reduce((s, l) => s + priceNow(l), 0);
    if (input.amountPaisa < asking * MIN_OFFER_RATIO || input.amountPaisa >= asking) {
      throw new UnprocessableEntityException({
        message: `Offer between ${formatNpr(Math.ceil(asking * MIN_OFFER_RATIO))} and ${formatNpr(asking - 100)}`,
        code: 'OFFER_OUT_OF_RANGE',
      });
    }
    return this.db.$transaction(async (tx) => {
      await tx.offer.updateMany({
        where: { conversationId, status: 'pending' },
        data: { status: 'expired' },
      });
      const offer = await tx.offer.create({
        data: {
          conversationId,
          listingIds: input.listingIds,
          amountPaisa: input.amountPaisa,
          createdByUserId: buyer.id,
          expiresAt: new Date(Date.now() + OFFER_TTL_MS),
        },
      });
      await this.conversations.append(
        tx,
        conversation,
        buyer,
        'offer',
        `Offered ${formatNpr(input.amountPaisa)}`,
        false,
        offer.id,
      );
      return this.present(offer);
    });
  }

  async counter(user: AuthUser, offerId: string, amountPaisa: number) {
    const { offer, conversation } = await this.actionable(user, offerId);
    if (offer.createdByUserId === user.id)
      throw new ForbiddenException({ message: 'You cannot counter your own offer', code: 'OWN_OFFER' });
    // Same bounds as a first offer: at least the minimum share of the asking price, at most the price.
    const listings = await this.db.listing.findMany({
      where: { id: { in: offer.listingIds } },
      select: { pricePaisa: true, salePricePaisa: true, saleEndsAt: true },
    });
    // What the items cost right now: during a sale, an offer must beat the sale price.
    const asking = listings.reduce((s, l) => s + priceNow(l), 0);
    if (amountPaisa < asking * MIN_OFFER_RATIO || amountPaisa > asking) {
      throw new UnprocessableEntityException({
        message: `Counter between ${formatNpr(Math.ceil(asking * MIN_OFFER_RATIO))} and ${formatNpr(asking)}`,
        code: 'OFFER_OUT_OF_RANGE',
      });
    }
    return this.db.$transaction(async (tx) => {
      await tx.offer.update({ where: { id: offerId }, data: { status: 'countered' } });
      const counter = await tx.offer.create({
        data: {
          conversationId: offer.conversationId,
          listingIds: offer.listingIds,
          amountPaisa,
          createdByUserId: user.id,
          expiresAt: new Date(Date.now() + OFFER_TTL_MS),
        },
      });
      await this.conversations.append(
        tx,
        conversation,
        user,
        'offer',
        `Countered with ${formatNpr(amountPaisa)}`,
        false,
        counter.id,
      );
      return this.present(counter);
    });
  }

  async accept(user: AuthUser, offerId: string) {
    const { offer, conversation } = await this.actionable(user, offerId);
    if (offer.createdByUserId === user.id)
      throw new ForbiddenException({ message: 'The other side must accept', code: 'OWN_OFFER' });
    return this.db.$transaction(async (tx) => {
      // Accepted offers stay valid for checkout for another 24 hours.
      const accepted = await tx.offer.update({
        where: { id: offerId },
        data: { status: 'accepted', expiresAt: new Date(Date.now() + OFFER_TTL_MS) },
      });
      await this.conversations.append(
        tx,
        conversation,
        user,
        'system',
        `Accepted ${formatNpr(offer.amountPaisa)}. Check out within 24 hours.`,
        false,
        offerId,
      );
      return this.present(accepted);
    });
  }

  async decline(user: AuthUser, offerId: string) {
    const { conversation } = await this.actionable(user, offerId);
    return this.db.$transaction(async (tx) => {
      const declined = await tx.offer.update({ where: { id: offerId }, data: { status: 'declined' } });
      await this.conversations.append(tx, conversation, user, 'system', 'Offer declined', false, offerId);
      return this.present(declined);
    });
  }

  private async actionable(user: AuthUser, offerId: string) {
    const offer = await this.db.offer.findUnique({ where: { id: offerId } });
    if (!offer) throw new NotFoundException();
    const conversation = await this.conversations.participant(user, offer.conversationId);
    if (offer.status !== 'pending' || offer.expiresAt <= new Date()) {
      throw new ConflictException({ message: 'This offer is no longer open', code: 'OFFER_CLOSED' });
    }
    return { offer, conversation };
  }

  present(offer: Offer) {
    return {
      id: offer.id,
      conversationId: offer.conversationId,
      listingIds: offer.listingIds,
      amountPaisa: offer.amountPaisa,
      status: offer.status,
      createdByUserId: offer.createdByUserId,
      expiresAt: offer.expiresAt,
    };
  }
}
