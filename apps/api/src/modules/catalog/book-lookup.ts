import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';

/** Digits only (X allowed as an ISBN-10 check digit), checksum verified; null when invalid. */
export function normalizeIsbn(raw: string): string | null {
  const s = raw.replace(/[\s-]/g, '').toUpperCase();
  if (/^\d{13}$/.test(s)) {
    const sum = [...s].reduce((acc, d, i) => acc + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
    return sum % 10 === 0 ? s : null;
  }
  if (/^\d{9}[\dX]$/.test(s)) {
    const sum = [...s].reduce((acc, d, i) => acc + (d === 'X' ? 10 : Number(d)) * (10 - i), 0);
    return sum % 11 === 0 ? s : null;
  }
  return null;
}

export interface BookInfo {
  isbn: string;
  title: string | null;
  author: string | null;
  year: string | null;
}

const OPEN_LIBRARY = 'https://openlibrary.org';
const HIT_TTL_SEC = 30 * 86_400;
const MISS_TTL_SEC = 86_400;

/**
 * Book details from a scanned ISBN, so sellers don't type title and author. Only ever calls
 * Open Library (fixed host, ids built from validated digits), with a short timeout; answers
 * are cached, misses too.
 */
@Injectable()
export class BookLookup {
  private readonly logger = new Logger(BookLookup.name);

  constructor(private readonly redis: Redis) {}

  async byIsbn(raw: string): Promise<BookInfo> {
    const isbn = normalizeIsbn(raw);
    if (!isbn) throw new BadRequestException({ message: 'That is not a valid ISBN', code: 'ISBN_INVALID' });
    const key = `isbn:${isbn}`;
    const cached = await this.redis.get(key);
    if (cached) return JSON.parse(cached) as BookInfo;

    const info = await this.fetch(isbn).catch((error: unknown) => {
      this.logger.warn(`ISBN lookup failed: ${String(error)}`);
      return null;
    });
    const result: BookInfo = info ?? { isbn, title: null, author: null, year: null };
    await this.redis.set(key, JSON.stringify(result), 'EX', info?.title ? HIT_TTL_SEC : MISS_TTL_SEC);
    return result;
  }

  private async fetch(isbn: string): Promise<BookInfo | null> {
    const book = await this.get<{ title?: string; authors?: { key?: string }[]; publish_date?: string }>(
      `/isbn/${isbn}.json`,
    );
    if (!book?.title) return null;
    const authorKey = book.authors?.[0]?.key;
    const author =
      authorKey && /^\/authors\/OL\d+A$/.test(authorKey)
        ? await this.get<{ name?: string }>(`${authorKey}.json`)
        : null;
    return {
      isbn,
      title: book.title.slice(0, 120),
      author: author?.name?.slice(0, 80) ?? null,
      year: book.publish_date?.match(/\d{4}/)?.[0] ?? null,
    };
  }

  private async get<T>(path: string): Promise<T | null> {
    const res = await fetch(`${OPEN_LIBRARY}${path}`, {
      headers: { accept: 'application/json', 'user-agent': 'Pikzu/1.0 (marketplace book lookup)' },
      signal: AbortSignal.timeout(4_000),
      redirect: 'error',
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Open Library ${res.status}`);
    if (Number(res.headers.get('content-length') ?? 0) > 512_000)
      throw new Error('Open Library answer too large');
    return (await res.json()) as T;
  }
}
