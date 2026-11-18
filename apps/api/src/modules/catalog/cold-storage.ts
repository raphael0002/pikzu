import { Injectable } from '@nestjs/common';
import { PrismaClient } from '@pikzu/db';
import { StorageService } from '../../platform/storage/storage.service.js';

/** No views for this long: the clip moves to its cold form. */
export const COLD_AFTER_DAYS = 90;

/**
 * Cold storage (blueprint "storage lifecycle"): a clip nobody has watched for 90 days keeps only
 * its 480p rendition and poster; the 1080p, 720p and 240p files are deleted. The player already
 * falls back to whatever rendition exists, so old listings keep playing.
 */
@Injectable()
export class ColdStorage {
  constructor(
    private readonly db: PrismaClient,
    private readonly storage: StorageService,
  ) {}

  async run(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - COLD_AFTER_DAYS * 86_400_000);
    const assets = await this.db.$queryRaw<
      { id: string; r1080: string | null; r720: string | null; r240: string | null }[]
    >`
      SELECT m.id::text AS id, m.rendition_1080_key AS r1080, m.rendition_720_key AS r720, m.rendition_240_key AS r240
      FROM media_assets m JOIN listings l ON l.media_asset_id = m.id
      WHERE m.status = 'ready' AND m.rendition_480_key IS NOT NULL
        AND (m.rendition_1080_key IS NOT NULL OR m.rendition_720_key IS NOT NULL OR m.rendition_240_key IS NOT NULL)
        AND COALESCE(l.published_at, l.created_at) < ${cutoff}
        AND NOT EXISTS (
          SELECT 1 FROM feed_events e
          WHERE e.listing_id = l.id AND e.event IN ('view', 'complete') AND e.created_at >= ${cutoff})
      LIMIT 200`;
    for (const a of assets) {
      for (const key of [a.r1080, a.r720, a.r240]) if (key) await this.storage.deleteMedia(key);
      await this.db.mediaAsset.update({
        where: { id: a.id },
        data: { rendition1080Key: null, rendition720Key: null, rendition240Key: null },
      });
    }
    return assets.length;
  }
}
