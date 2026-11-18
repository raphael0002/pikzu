import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { StorageService } from '../../platform/storage/storage.service.js';
import { PrismaClient, type CategorySchema } from '@pikzu/db';
import { Ajv, type ValidateFunction } from 'ajv';
import addFormatsModule from 'ajv-formats';

// ajv-formats is CommonJS; under NodeNext the callable may sit on `.default`.
const addFormats = ((addFormatsModule as unknown as { default?: unknown }).default ?? addFormatsModule) as (
  ajv: Ajv,
) => Ajv;

/**
 * Server-driven category engine. Each listing validates against the schema *version* it
 * was created with, so editing a category never invalidates existing listings.
 */
@Injectable()
export class CategoryService {
  private readonly ajv = addFormats(new Ajv({ allErrors: true, strict: false }));
  private readonly validators = new Map<string, ValidateFunction>();

  constructor(
    private readonly db: PrismaClient,
    private readonly storage: StorageService,
  ) {}

  /**
   * Live item count and up to three recent cover pictures per category, for the Explore tiles.
   * One grouped query; covers prefer the first photo, else the clip poster.
   */
  async showcase(): Promise<Map<string, { liveCount: number; covers: string[] }>> {
    const rows = await this.db.$queryRaw<{ slug: string; n: number; covers: (string | null)[] }[]>`
      SELECT l.category_slug AS slug, count(*)::int AS n,
             (array_agg(coalesce(l.images[1], m.poster_key) ORDER BY l.created_at DESC))[1:6] AS covers
      FROM listings l LEFT JOIN media_assets m ON m.id = l.media_asset_id
      WHERE l.status = 'active'
      GROUP BY l.category_slug`;
    return new Map(
      rows.map((r) => [
        r.slug,
        {
          liveCount: r.n,
          covers: r.covers
            .filter((c): c is string => !!c)
            .map((c) => (c.startsWith('http') ? c : this.storage.publicUrl(c)))
            .slice(0, 3),
        },
      ]),
    );
  }

  /** Latest active version of each category. */
  async listActive(): Promise<CategorySchema[]> {
    const rows = await this.db.categorySchema.findMany({
      where: { isActive: true },
      orderBy: [{ slug: 'asc' }, { version: 'desc' }],
    });
    return rows.filter((row, i) => i === 0 || rows[i - 1]!.slug !== row.slug);
  }

  async getActive(slug: string): Promise<CategorySchema> {
    const category = await this.db.categorySchema.findFirst({
      where: { slug, isActive: true },
      orderBy: { version: 'desc' },
    });
    if (category) return category;
    const exists = await this.db.categorySchema.count({ where: { slug } });
    if (exists)
      throw new UnprocessableEntityException({
        message: 'Category is not open yet',
        code: 'CATEGORY_INACTIVE',
      });
    throw new NotFoundException({ message: 'Unknown category', code: 'CATEGORY_NOT_FOUND' });
  }

  getVersion(slug: string, version: number): Promise<CategorySchema | null> {
    return this.db.categorySchema.findUnique({ where: { slug_version: { slug, version } } });
  }

  validateSpecs(category: CategorySchema, specs: Record<string, unknown>): void {
    const key = `${category.slug}@${category.version}`;
    let validate = this.validators.get(key);
    if (!validate) {
      validate = this.ajv.compile(category.jsonSchema as object);
      this.validators.set(key, validate);
    }
    if (!validate(specs)) {
      const detail = (validate.errors ?? [])
        .map((e) => `${e.instancePath || 'specs'} ${e.message ?? 'is invalid'}`)
        .join('; ');
      throw new BadRequestException({ message: detail, code: 'SPECS_INVALID' });
    }
  }

  present(category: CategorySchema) {
    return {
      slug: category.slug,
      version: category.version,
      name: { en: category.nameEn, ne: category.nameNe },
      jsonSchema: category.jsonSchema,
      uiSchema: category.uiSchema,
      videoPrompts: category.videoPrompts,
      minVideoSec: category.minVideoSec,
      maxVideoSec: category.maxVideoSec,
      requiresImei: category.requiresImei,
      codAllowed: category.codAllowed,
      claimWindowHours: category.claimWindowHours,
    };
  }
}
