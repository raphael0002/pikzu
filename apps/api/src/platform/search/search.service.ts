import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { searchSynonyms } from '../../modules/catalog/query-parser.js';
import { Meilisearch, type Index } from 'meilisearch';
import { AppConfig } from '../config/config.module.js';

export interface ListingDocument {
  id: string;
  title: string;
  description: string;
  categorySlug: string;
  sellerId: string;
  sellerHandle: string;
  city: string | null;
  pricePaisa: number;
  brand: string | null;
  size: string | null;
  condition: string | null;
  publishedAt: number;
  hashtags: string[];
  /** Words spoken in the clip and read from it (speech to text + OCR). */
  spoken?: string;
}

export interface ListingSearchQuery {
  q: string;
  categorySlug?: string;
  city?: string;
  size?: string;
  brand?: string;
  condition?: string;
  minPricePaisa?: number;
  maxPricePaisa?: number;
  sort?: 'relevance' | 'newest' | 'price_asc' | 'price_desc';
  limit: number;
  offset: number;
}

/** Quotes a value for a Meilisearch filter expression. */
const quote = (value: string) => `"${value.replace(/["\\]/g, (c) => `\\${c}`)}"`;

export function buildFilter(query: ListingSearchQuery): string[] {
  const filter: string[] = [];
  if (query.categorySlug) filter.push(`categorySlug = ${quote(query.categorySlug)}`);
  if (query.city) filter.push(`city = ${quote(query.city)}`);
  if (query.size) filter.push(`size = ${quote(query.size)}`);
  if (query.brand) filter.push(`brand = ${quote(query.brand)}`);
  if (query.condition) filter.push(`condition = ${quote(query.condition)}`);
  if (query.minPricePaisa !== undefined) filter.push(`pricePaisa >= ${Math.trunc(query.minPricePaisa)}`);
  if (query.maxPricePaisa !== undefined) filter.push(`pricePaisa <= ${Math.trunc(query.maxPricePaisa)}`);
  return filter;
}

const SORT: Record<NonNullable<ListingSearchQuery['sort']>, string[]> = {
  relevance: [],
  newest: ['publishedAt:desc'],
  price_asc: ['pricePaisa:asc'],
  price_desc: ['pricePaisa:desc'],
};

/** Typo-tolerant listing search (Meilisearch). Only active, approved listings are indexed. */
@Injectable()
export class SearchService implements OnModuleInit {
  private readonly logger = new Logger(SearchService.name);
  private readonly index: Index<ListingDocument>;
  private readonly client: Meilisearch;

  constructor(config: AppConfig) {
    this.client = new Meilisearch({
      host: config.env.MEILI_HOST,
      ...(config.env.MEILI_API_KEY ? { apiKey: config.env.MEILI_API_KEY } : {}),
    });
    this.index = this.client.index<ListingDocument>(`${config.env.MEILI_INDEX_PREFIX}listings`);
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.client.createIndex(this.index.uid, { primaryKey: 'id' }).waitTask();
      await this.index
        .updateSettings({
          searchableAttributes: ['title', 'hashtags', 'brand', 'description', 'spoken', 'sellerHandle'],
          filterableAttributes: [
            'categorySlug',
            'city',
            'size',
            'brand',
            'condition',
            'pricePaisa',
            'sellerId',
          ],
          sortableAttributes: ['publishedAt', 'pricePaisa'],
          // "sort" first: a chosen order (price, newest) wins over text relevance. With no sort
          // requested the rule is a no-op, so relevance search ranks as before.
          rankingRules: ['sort', 'words', 'typo', 'proximity', 'attribute', 'exactness'],
          // Romanized/Devanagari Nepali and common spellings (jutta → shoes, sari → saree).
          synonyms: searchSynonyms(),
          // Short fashion words ("denm", "jens") should still match.
          typoTolerance: { minWordSizeForTypos: { oneTypo: 4, twoTypos: 8 } },
        })
        .waitTask();
    } catch (error) {
      // Search being down must not stop the API; queries fall back to PostgreSQL.
      this.logger.warn(`Meilisearch setup skipped: ${(error as Error).message}`);
    }
  }

  async upsert(documents: ListingDocument[]): Promise<void> {
    await this.index.addDocuments(documents, { primaryKey: 'id' }).waitTask();
  }

  /** Drops every document (full reindex after data loss; test isolation). */
  async reset(): Promise<void> {
    await this.index.deleteAllDocuments().waitTask();
  }

  async remove(id: string): Promise<void> {
    await this.index.deleteDocument(id).waitTask();
  }

  async search(query: ListingSearchQuery): Promise<{ ids: string[]; total: number }> {
    const result = await this.index.search(query.q, {
      filter: buildFilter(query),
      sort: SORT[query.sort ?? 'relevance'],
      limit: query.limit,
      offset: query.offset,
      attributesToRetrieve: ['id'],
    });
    return { ids: result.hits.map((h) => h.id), total: result.estimatedTotalHits ?? result.hits.length };
  }
}
