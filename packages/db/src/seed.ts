import { createPrismaClient } from './index.js';
import { COURIER_SEEDS } from './delivery-zones.js';
import { CATEGORY_SEEDS, COURIER_ZONE_SEEDS } from './seed-data.js';

/** Idempotent reference-data seed. Safe to run on every deploy. */
async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  const db = createPrismaClient({ url, maxConnections: 2 });

  try {
    for (const category of CATEGORY_SEEDS) {
      // Versions are immutable once created; only activation and display text can change.
      await db.categorySchema.upsert({
        where: { slug_version: { slug: category.slug, version: category.version } },
        create: category,
        // Display text may change; the schema of a version never does.
        update: {
          isActive: category.isActive,
          nameEn: category.nameEn,
          nameNe: category.nameNe,
          videoPrompts: category.videoPrompts,
        },
      });
    }
    for (const courier of COURIER_SEEDS) {
      // Ops own names, modes and on/off once a courier exists.
      await db.courier.upsert({ where: { code: courier.code }, create: courier, update: {} });
    }
    for (const zone of COURIER_ZONE_SEEDS) {
      await db.courierZone.upsert({
        where: {
          courier_district_municipality: {
            courier: zone.courier,
            district: zone.district,
            municipality: zone.municipality,
          },
        },
        create: zone,
        // Zone codes follow courier configuration; fees stay as ops set them.
        // Existing zones keep the fees and codes ops set.
        update: {},
      });
    }
    console.warn(`seeded ${CATEGORY_SEEDS.length} categories, ${COURIER_ZONE_SEEDS.length} courier zones`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
