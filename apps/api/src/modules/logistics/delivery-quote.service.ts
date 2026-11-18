import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { PrismaClient, type CourierCode } from '@pikzu/db';

export interface DeliveryQuote {
  courier: CourierCode;
  deliveryFeePaisa: number;
  etaDays: number;
  codSupported: boolean;
  zoneCode: string;
}

/**
 * Picks the courier and fee for a destination from the courier_zones table
 * (Pathao same-day in the valley, NCM nationwide). Municipality-specific rows win
 * over the district default; then cheapest, then fastest.
 */
@Injectable()
export class DeliveryQuoteService {
  constructor(private readonly db: PrismaClient) {}

  async quote(district: string, municipality: string): Promise<DeliveryQuote> {
    const zones = await this.db.courierZone.findMany({
      where: { district, municipality: { in: [municipality, ''] } },
    });
    const best = zones.sort(
      (a, b) =>
        Number(b.municipality !== '') - Number(a.municipality !== '') ||
        a.deliveryFeePaisa - b.deliveryFeePaisa ||
        a.etaDays - b.etaDays,
    )[0];
    if (!best) {
      throw new UnprocessableEntityException({
        message: `We don't deliver to ${district} yet`,
        code: 'DELIVERY_UNAVAILABLE',
      });
    }
    return {
      courier: best.courier,
      deliveryFeePaisa: best.deliveryFeePaisa,
      etaDays: best.etaDays,
      codSupported: best.codSupported,
      zoneCode: best.zoneCode,
    };
  }
}
