import { Injectable, Logger } from '@nestjs/common';
import { PrismaClient } from '@pikzu/db';
import { AppConfig } from '../../platform/config/config.module.js';
import { StorageService } from '../../platform/storage/storage.service.js';

/** Semantic matches must be at least this close (cosine distance) to count. */
export const SEMANTIC_MAX_DISTANCE = 0.62;

/** pgvector literal: '[0.1,0.2,...]'. */
export const vec = (v: number[]) => `[${v.map((x) => (Number.isFinite(x) ? x : 0)).join(',')}]`;

/**
 * Semantic layer (blueprint Phase 2): CLIP text + photo embeddings in pgvector, and the words
 * spoken in or shown on a clip (Whisper + OCR via the ML sidecar). Everything degrades to
 * keyword search when the sidecar is off.
 */
@Injectable()
export class SemanticIndex {
  private readonly logger = new Logger(SemanticIndex.name);

  constructor(
    private readonly db: PrismaClient,
    private readonly config: AppConfig,
    private readonly storage: StorageService,
  ) {}

  get enabled() {
    return Boolean(this.config.env.ML_URL);
  }

  private async ml<T>(path: string, body: unknown): Promise<T> {
    const res = await fetch(`${this.config.env.ML_URL!.replace(/\/$/, '')}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(path === '/transcribe' ? 300_000 : 30_000),
    });
    if (!res.ok) throw new Error(`ml ${path} ${res.status}`);
    return (await res.json()) as T;
  }

  async embedQuery(text: string): Promise<number[] | null> {
    if (!this.enabled || !text.trim()) return null;
    try {
      return (
        (await this.ml<{ vectors: number[][] }>('/embed/text', { texts: [text.slice(0, 200)] })).vectors[0] ??
        null
      );
    } catch (e) {
      this.logger.warn(`query embedding failed: ${(e as Error).message}`);
      return null;
    }
  }

  async embedImage(input: { url?: string; base64?: string }): Promise<number[]> {
    return (await this.ml<{ vector: number[] }>('/embed/image', input)).vector;
  }

  /**
   * (Re)indexes one listing: transcript + on-screen text from its clip (once), then text and
   * cover-photo embeddings.
   */
  async index(listingId: string): Promise<void> {
    if (!this.enabled) return;
    const l = await this.db.listing.findUnique({
      where: { id: listingId },
      include: { hashtags: { select: { tag: true } }, mediaAsset: true },
    });
    if (!l) return;
    let { transcript, screenText } = l;
    const asset = l.mediaAsset;
    const clipUrl = asset?.rendition480Key ? this.storage.publicUrl(asset.rendition480Key) : null;
    if (clipUrl && transcript === null) {
      transcript = await this.ml<{ text: string }>('/transcribe', { url: clipUrl }).then(
        (r) => r.text,
        () => null,
      );
    }
    const poster = asset?.posterKey ? this.storage.publicUrl(asset.posterKey) : null;
    if (poster && screenText === null) {
      screenText = await this.ml<{ text: string }>('/ocr', { url: poster }).then(
        (r) => r.text,
        () => null,
      );
    }
    const text = [
      l.title,
      l.hashtags.map((h) => `#${h.tag}`).join(' '),
      screenText,
      transcript,
      l.description,
    ]
      .filter(Boolean)
      .join('. ')
      .slice(0, 400);
    const [textVec] = (await this.ml<{ vectors: number[][] }>('/embed/text', { texts: [text] })).vectors;
    const cover = l.images[0] ?? poster;
    const imageVec = cover ? await this.embedImage({ url: cover }).catch(() => null) : null;
    await this.db.$executeRaw`
      UPDATE listings SET
        transcript = ${transcript ?? ''},
        screen_text = ${screenText ?? ''},
        text_embedding = ${textVec ? vec(textVec) : null}::vector(384),
        image_embedding = ${imageVec ? vec(imageVec) : null}::vector
      WHERE id = ${listingId}::uuid`;
  }

  /**
   * Live listings close in meaning to the query vector. Only real matches: cosine distance
   * under [maxDistance] (all-MiniLM: related phrases sit under ~0.6, unrelated near 0.8-1).
   */
  async nearestByText(v: number[], limit = 100, maxDistance = SEMANTIC_MAX_DISTANCE): Promise<string[]> {
    const rows = await this.db.$queryRaw<{ id: string }[]>`
      SELECT id::text AS id FROM listings
      WHERE status = 'active' AND moderation_status = 'approved' AND text_embedding IS NOT NULL
        AND (text_embedding <=> ${vec(v)}::vector) < ${maxDistance}
      ORDER BY text_embedding <=> ${vec(v)}::vector LIMIT ${limit}`;
    return rows.map((r) => r.id);
  }

  /** Visually similar live listings to [v] by cover photo. */
  async nearestByImage(
    v: number[],
    limit = 40,
    excludeId?: string,
  ): Promise<{ id: string; distance: number }[]> {
    return this.db.$queryRaw<{ id: string; distance: number }[]>`
      SELECT id::text AS id, (image_embedding <=> ${vec(v)}::vector)::float8 AS distance FROM listings
      WHERE status = 'active' AND moderation_status = 'approved' AND image_embedding IS NOT NULL
        AND id <> ${excludeId ?? '00000000-0000-0000-0000-000000000000'}::uuid
      ORDER BY image_embedding <=> ${vec(v)}::vector LIMIT ${limit}`;
  }
}
