import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/** Nepali mobile numbers: 98x/97x, 10 digits (NTC/Ncell/SmartCell). */
export const nepaliMobile = z
  .string()
  .trim()
  .transform((v) => v.replace(/^(\+?977)?[\s-]*/, '').replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^9[678]\d{8}$/, 'Enter a valid Nepali mobile number'));

const addressSchema = z.object({
  label: z.string().trim().min(1).max(30).default('Home'),
  recipientName: z.string().trim().min(2).max(80),
  phone: nepaliMobile,
  province: z.number().int().min(1).max(7),
  district: z.string().trim().min(2).max(40),
  municipality: z.string().trim().min(2).max(80),
  ward: z.number().int().min(1).max(35),
  tole: z.string().trim().min(1).max(120),
  /** Nepali addresses rely on landmarks: required. */
  landmark: z.string().trim().min(3).max(120),
  isDefault: z.boolean().default(false),
});

export class CreateAddressDto extends createZodDto(addressSchema) {}

/** Edits replace the whole address (clients send the full form); an edit never clears the default. */
export class UpdateAddressDto extends createZodDto(addressSchema) {}

const listingIds = z
  .array(z.uuid())
  .min(1)
  .max(5)
  .refine((ids) => new Set(ids).size === ids.length, 'Duplicate listings');

export class QuoteOrderDto extends createZodDto(
  z.object({
    listingIds,
    addressId: z.uuid(),
    offerId: z.uuid().optional(),
    promoCode: z.string().trim().max(20).optional(),
  }),
) {}

export class CreateOrderDto extends createZodDto(
  z.object({
    listingIds,
    addressId: z.uuid(),
    paymentMethod: z.enum(['esewa', 'khalti', 'connectips', 'cod']),
    offerId: z.uuid().optional(),
    promoCode: z.string().trim().max(20).optional(),
  }),
) {}

export class CancelOrderDto extends createZodDto(z.object({ reason: z.string().trim().min(3).max(300) })) {}

export class ListOrdersQuery extends createZodDto(
  z.object({ role: z.enum(['buyer', 'seller']).default('buyer') }),
) {}
