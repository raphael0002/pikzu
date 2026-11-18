import { createZodDto } from 'nestjs-zod';
import { IMAGE_PURPOSES } from '../../platform/storage/cloudinary-images.js';
import { z } from 'zod';

const contentType = z.enum(['video/mp4', 'video/quicktime']);

export class CreateUploadDto extends createZodDto(
  z.object({
    kind: z.enum(['listing_clip', 'dispute_clip']),
    contentType,
    /** SHA-256 of the file (hex): reused clips are refused before uploading. */
    sha256: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/)
      .optional(),
  }),
) {}

export class PartUrlsDto extends createZodDto(
  z.object({ partNumbers: z.array(z.number().int().min(1).max(10_000)).min(1).max(50) }),
) {}

export class RefreshUploadDto extends createZodDto(z.object({ contentType })) {}

/** Accepts our minimal `{ key }` and the R2 event-notification shape `{ object: { key } }`. */
export class StorageEventDto extends createZodDto(
  z.object({
    key: z.string().max(512).optional(),
    object: z.object({ key: z.string().max(512) }).optional(),
  }),
) {}

export class SignImageDto extends createZodDto(z.object({ purpose: z.enum(IMAGE_PURPOSES) })) {}
