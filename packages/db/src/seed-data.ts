/**
 * Category definitions (server-driven forms). The API validates listing specs against
 * `jsonSchema`; clients render fields from `uiSchema`; the recorder shows `videoPrompts`.
 * Pikzu is a general video-first marketplace: fashion, shoes, phones, laptops, gadgets, home,
 * beauty, books, sports, kids and more. Room liquidation stays off until cargo couriers exist.
 */
import type { Prisma } from './generated/prisma/client.js';

const condition = {
  type: 'string',
  enum: ['new', 'new_with_tags', 'like_new', 'good', 'fair'],
  title: 'Condition',
} as const;

const prompt = (en: string, ne: string) => ({ en, ne });
const proofPrompt = prompt(
  'Show or say the proof code on screen',
  'स्क्रिनमा देखिएको प्रमाण कोड देखाउनुहोस् वा भन्नुहोस्',
);

export interface CategorySeed {
  slug: string;
  version: number;
  nameEn: string;
  nameNe: string;
  jsonSchema: Prisma.InputJsonObject;
  uiSchema: Prisma.InputJsonObject;
  videoPrompts: { en: string; ne: string }[];
  minVideoSec: number;
  maxVideoSec: number;
  requiresImei: boolean;
  codAllowed: boolean;
  claimWindowHours: number;
  isActive: boolean;
}

/** Compact builder for general categories: a type list, brand, condition, extras, prompts. */
function general(
  slug: string,
  nameEn: string,
  nameNe: string,
  types: string[],
  prompts: { en: string; ne: string }[],
  extra: Record<string, Prisma.InputJsonValue> = {},
  opts: Partial<Pick<CategorySeed, 'minVideoSec' | 'maxVideoSec' | 'claimWindowHours' | 'codAllowed'>> = {},
): CategorySeed {
  const extraKeys = Object.keys(extra);
  return {
    slug,
    version: 1,
    nameEn,
    nameNe,
    jsonSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['itemType', 'condition'],
      properties: {
        itemType: { type: 'string', title: 'Type', enum: types },
        brand: { type: 'string', title: 'Brand', maxLength: 60 },
        color: { type: 'string', title: 'Colour', maxLength: 40 },
        condition,
        ...extra,
        flaws: { type: 'string', title: 'Flaws', maxLength: 300 },
      },
    },
    uiSchema: {
      order: ['itemType', 'brand', 'condition', 'color', ...extraKeys, 'flaws'],
      widgets: { flaws: 'textarea' },
      filters: ['itemType', 'brand', 'condition'],
    },
    videoPrompts: [...prompts, proofPrompt],
    minVideoSec: opts.minVideoSec ?? 8,
    maxVideoSec: opts.maxVideoSec ?? 30,
    requiresImei: false,
    codAllowed: opts.codAllowed ?? true,
    claimWindowHours: opts.claimWindowHours ?? 24,
    isActive: true,
  };
}

const sizeText = { type: 'string', title: 'Size', maxLength: 20 } as const;

export const CATEGORY_SEEDS: CategorySeed[] = [
  {
    slug: 'thrift-ethnic',
    version: 1,
    nameEn: 'Fashion & ethnic wear',
    nameNe: 'फेसन र परम्परागत पहिरन',
    jsonSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['garmentType', 'size', 'condition'],
      properties: {
        garmentType: {
          type: 'string',
          title: 'Type',
          enum: ['top', 'dress', 'kurta', 'saree', 'lehenga', 'jacket', 'jeans', 'skirt', 'other'],
        },
        size: { type: 'string', title: 'Size', enum: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Free size'] },
        brand: { type: 'string', title: 'Brand', maxLength: 60 },
        color: { type: 'string', title: 'Colour', maxLength: 40 },
        condition,
        chestCm: { type: 'number', title: 'Chest (cm)', minimum: 20, maximum: 200 },
        lengthCm: { type: 'number', title: 'Length (cm)', minimum: 20, maximum: 300 },
        waistCm: { type: 'number', title: 'Waist (cm)', minimum: 20, maximum: 200 },
        flaws: { type: 'string', title: 'Flaws', maxLength: 300 },
      },
    },
    uiSchema: {
      order: [
        'garmentType',
        'size',
        'condition',
        'brand',
        'color',
        'chestCm',
        'lengthCm',
        'waistCm',
        'flaws',
      ],
      widgets: { flaws: 'textarea' },
      filters: ['garmentType', 'size', 'condition'],
    },
    videoPrompts: [
      prompt('Show the front and back', 'अगाडि र पछाडि देखाउनुहोस्'),
      prompt('Show the inner size tag', 'भित्रको साइज ट्याग देखाउनुहोस्'),
      prompt('Show the fabric up close', 'कपडा नजिकबाट देखाउनुहोस्'),
      prompt('Show any flaws clearly', 'कुनै दाग वा खोट भए स्पष्ट देखाउनुहोस्'),
      proofPrompt,
    ],
    minVideoSec: 8,
    maxVideoSec: 30,
    requiresImei: false,
    codAllowed: true,
    claimWindowHours: 24,
    isActive: true,
  },
  {
    slug: 'sneakers-streetwear',
    version: 1,
    nameEn: 'Shoes, sneakers & streetwear',
    nameNe: 'जुत्ता, स्निकर र स्ट्रिटवेयर',
    jsonSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['itemType', 'brand', 'size', 'condition'],
      properties: {
        itemType: {
          type: 'string',
          title: 'Type',
          enum: ['sneakers', 'hoodie', 'tshirt', 'jacket', 'pants', 'cap', 'bag', 'other'],
        },
        brand: { type: 'string', title: 'Brand', minLength: 1, maxLength: 60 },
        model: { type: 'string', title: 'Model', maxLength: 80 },
        sizeSystem: { type: 'string', title: 'Size system', enum: ['EU', 'UK', 'US', 'Clothing'] },
        size: { type: 'string', title: 'Size', minLength: 1, maxLength: 10 },
        condition,
        hasBox: { type: 'boolean', title: 'Original box' },
        hasReceipt: { type: 'boolean', title: 'Receipt' },
        flaws: { type: 'string', title: 'Flaws', maxLength: 300 },
      },
    },
    uiSchema: {
      order: [
        'itemType',
        'brand',
        'model',
        'sizeSystem',
        'size',
        'condition',
        'hasBox',
        'hasReceipt',
        'flaws',
      ],
      widgets: { flaws: 'textarea' },
      filters: ['itemType', 'brand', 'size', 'condition'],
    },
    videoPrompts: [
      prompt('Show both sides and the soles', 'दुवै तर्फ र तलुवा देखाउनुहोस्'),
      prompt('Show the size label inside', 'भित्रको साइज लेबल देखाउनुहोस्'),
      prompt('Show creasing or wear up close', 'चाउरी वा घिसिएको भाग नजिकबाट देखाउनुहोस्'),
      prompt('Show the box and receipt if you have them', 'बक्स र बिल भए देखाउनुहोस्'),
      proofPrompt,
    ],
    minVideoSec: 8,
    maxVideoSec: 30,
    requiresImei: false,
    codAllowed: true,
    claimWindowHours: 24,
    isActive: true,
  },
  {
    slug: 'books-exam',
    version: 1,
    nameEn: 'Books & exam bundles',
    nameNe: 'किताब र परीक्षा सेट',
    jsonSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['title', 'condition'],
      properties: {
        title: { type: 'string', title: 'Book title', minLength: 1, maxLength: 120 },
        author: { type: 'string', title: 'Author', maxLength: 80 },
        isbn: { type: 'string', title: 'ISBN', pattern: '^[0-9Xx-]{10,17}$' },
        edition: { type: 'string', title: 'Edition', maxLength: 30 },
        exam: {
          type: 'string',
          title: 'Exam',
          enum: ['SEE', '+2', 'Bachelor', 'Loksewa', 'IOE entrance', 'Medical entrance', 'Other'],
        },
        bundleCount: { type: 'integer', title: 'Books in bundle', minimum: 1, maximum: 50 },
        condition,
        hasHighlights: { type: 'boolean', title: 'Has highlights/notes' },
      },
    },
    uiSchema: {
      order: ['title', 'author', 'isbn', 'edition', 'exam', 'bundleCount', 'condition', 'hasHighlights'],
      widgets: { isbn: 'barcode' },
      filters: ['exam', 'condition'],
    },
    videoPrompts: [
      prompt('Show the cover and spine', 'कभर र मेरुदण्ड देखाउनुहोस्'),
      prompt('Flip through the pages', 'पानाहरू पल्टाएर देखाउनुहोस्'),
      prompt('Show any damage or notes', 'कुनै क्षति वा नोट देखाउनुहोस्'),
      proofPrompt,
    ],
    minVideoSec: 8,
    maxVideoSec: 30,
    requiresImei: false,
    codAllowed: true,
    claimWindowHours: 24,
    isActive: true,
  },
  {
    slug: 'phones-laptops',
    version: 1,
    nameEn: 'Phones, laptops & PC parts',
    nameNe: 'फोन, ल्यापटप र पीसी पार्ट्स',
    jsonSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['deviceType', 'brand', 'model', 'condition'],
      properties: {
        deviceType: { type: 'string', title: 'Type', enum: ['phone', 'laptop', 'tablet', 'pc_part'] },
        brand: { type: 'string', title: 'Brand', minLength: 1, maxLength: 40 },
        model: { type: 'string', title: 'Model', minLength: 1, maxLength: 80 },
        storageGb: { type: 'integer', title: 'Storage (GB)', minimum: 1, maximum: 16384 },
        ramGb: { type: 'integer', title: 'RAM (GB)', minimum: 1, maximum: 512 },
        batteryHealthPct: { type: 'integer', title: 'Battery health (%)', minimum: 1, maximum: 100 },
        hasBox: { type: 'boolean', title: 'Original box' },
        hasBill: { type: 'boolean', title: 'VAT bill' },
        warrantyMonths: { type: 'integer', title: 'Warranty left (months)', minimum: 0, maximum: 60 },
        condition,
      },
    },
    uiSchema: {
      order: [
        'deviceType',
        'brand',
        'model',
        'storageGb',
        'ramGb',
        'batteryHealthPct',
        'condition',
        'hasBox',
        'hasBill',
        'warrantyMonths',
      ],
      filters: ['deviceType', 'brand', 'condition'],
    },
    videoPrompts: [
      prompt('Power it on and show the screen', 'खोलेर स्क्रिन देखाउनुहोस्'),
      prompt('Show the battery health screen', 'ब्याट्री हेल्थ स्क्रिन देखाउनुहोस्'),
      prompt('Show all sides and any scratches', 'सबै तर्फ र खोरिएको भाग देखाउनुहोस्'),
      prompt('Show the box and VAT bill', 'बक्स र भ्याट बिल देखाउनुहोस्'),
      proofPrompt,
    ],
    minVideoSec: 10,
    maxVideoSec: 30,
    requiresImei: true,
    codAllowed: false,
    claimWindowHours: 48,
    isActive: true,
  },
  {
    slug: 'room-liquidation',
    version: 1,
    nameEn: 'Room & flat liquidation',
    nameNe: 'कोठा/फ्ल्याट सामान बिक्री',
    jsonSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['itemCount', 'condition'],
      properties: {
        itemCount: { type: 'integer', title: 'Number of items', minimum: 1, maximum: 200 },
        includes: { type: 'string', title: 'What is included', maxLength: 500 },
        needsCargo: { type: 'boolean', title: 'Needs cargo pickup' },
        availableFrom: { type: 'string', title: 'Available from', format: 'date' },
        condition,
      },
    },
    uiSchema: { order: ['itemCount', 'includes', 'needsCargo', 'availableFrom', 'condition'], filters: [] },
    videoPrompts: [
      prompt('Walk through the room slowly', 'कोठा बिस्तारै घुमाएर देखाउनुहोस्'),
      prompt('Show each large item up close', 'ठूला सामान नजिकबाट देखाउनुहोस्'),
      proofPrompt,
    ],
    minVideoSec: 10,
    maxVideoSec: 30,
    requiresImei: false,
    codAllowed: false,
    claimWindowHours: 48,
    isActive: false,
  },
  general(
    'electronics-gadgets',
    'Electronics & gadgets',
    'इलेक्ट्रोनिक्स र ग्याजेट',
    ['headphones', 'earbuds', 'smartwatch', 'speaker', 'camera', 'gaming', 'tv', 'accessory', 'other'],
    [
      prompt('Power it on and show it working', 'खोलेर चलेको देखाउनुहोस्'),
      prompt('Show ports, buttons and screen up close', 'पोर्ट, बटन र स्क्रिन नजिकबाट देखाउनुहोस्'),
      prompt('Show the box, charger and bill if you have them', 'बक्स, चार्जर र बिल भए देखाउनुहोस्'),
    ],
    {
      model: { type: 'string', title: 'Model', maxLength: 80 },
      warrantyMonths: { type: 'number', title: 'Warranty left (months)', minimum: 0, maximum: 60 },
    },
    { minVideoSec: 10, claimWindowHours: 48 },
  ),
  general(
    'home-living',
    'Home & living',
    'घर र सजावट',
    ['furniture', 'kitchen', 'decor', 'bedding', 'lighting', 'appliance', 'storage', 'other'],
    [
      prompt('Show it from all sides', 'सबै तर्फबाट देखाउनुहोस्'),
      prompt('Show size against something familiar', 'चिनिने वस्तुसँग साइज देखाउनुहोस्'),
      prompt('Show scratches or wear up close', 'कोरिएको वा पुरानो भाग नजिकबाट देखाउनुहोस्'),
    ],
    {
      material: { type: 'string', title: 'Material', maxLength: 40 },
      dimensions: { type: 'string', title: 'Size (L×W×H cm)', maxLength: 40 },
    },
  ),
  general(
    'beauty-personal-care',
    'Beauty & personal care',
    'सौन्दर्य र व्यक्तिगत हेरचाह',
    ['skincare', 'makeup', 'haircare', 'fragrance', 'grooming', 'device', 'other'],
    [
      prompt('Show the seal and expiry date', 'सिल र म्याद सकिने मिति देखाउनुहोस्'),
      prompt('Show how much is left', 'कति बाँकी छ देखाउनुहोस्'),
    ],
    { expiry: { type: 'string', title: 'Expiry (YYYY-MM)', maxLength: 7 } },
  ),
  general(
    'bags-accessories',
    'Bags, watches & accessories',
    'झोला, घडी र एक्सेसरिज',
    ['handbag', 'backpack', 'wallet', 'watch', 'jewellery', 'sunglasses', 'belt', 'other'],
    [
      prompt('Show inside and outside', 'भित्र र बाहिर देखाउनुहोस्'),
      prompt('Show the logo, stitching and hardware up close', 'लोगो, सिलाइ र धातु भाग नजिकबाट देखाउनुहोस्'),
    ],
    { size: sizeText },
  ),
  general(
    'sports-outdoors',
    'Sports & outdoors',
    'खेलकुद र आउटडोर',
    ['cycle', 'fitness', 'trekking', 'football', 'cricket', 'badminton', 'camping', 'other'],
    [
      prompt('Show it in use or assembled', 'प्रयोगमा वा जोडिएको अवस्थामा देखाउनुहोस्'),
      prompt('Show wear and any damage', 'घिसिएको वा बिग्रिएको भाग देखाउनुहोस्'),
    ],
    { size: sizeText },
  ),
  general(
    'kids-toys',
    'Kids, baby & toys',
    'बच्चा र खेलौना',
    ['toy', 'clothing', 'stroller', 'feeding', 'school', 'other'],
    [
      prompt('Show it working or complete with all parts', 'सबै भाग सहित चलेको देखाउनुहोस्'),
      prompt('Show any wear up close', 'पुरानो भाग नजिकबाट देखाउनुहोस्'),
    ],
    { ageRange: { type: 'string', title: 'Age range', maxLength: 20 }, size: sizeText },
  ),
];

/**
 * Launch delivery zones (Kathmandu Valley). Fees/ETAs are placeholders until the NCM and
 * Pathao merchant rate cards are signed; ops edits fees in the admin console.
 * zoneCode format is courier-specific: NCM destination branch name; Pathao "<city_id>:<zone_id>"
 * (ids come from Pathao's /city-list and /cities/{id}/zone-list APIs).
 */
const VALLEY = [
  // Pathao models the valley as city 65 ("Kathmandu Valley") with neighbourhood zones;
  // these are district defaults verified against the Pathao sandbox city/zone APIs.
  { district: 'Kathmandu', ncmBranch: 'KATHMANDU', pathaoZone: '65:1266' }, // New Road
  { district: 'Lalitpur', ncmBranch: 'LALITPUR', pathaoZone: '65:1270' }, // Patan
  { district: 'Bhaktapur', ncmBranch: 'BHAKTAPUR', pathaoZone: '65:1693' }, // Bhaktapur Durbar Square
];

export const COURIER_ZONE_SEEDS = VALLEY.flatMap((zone) => [
  {
    courier: 'pathao' as const,
    district: zone.district,
    municipality: '',
    zoneCode: zone.pathaoZone,
    deliveryFeePaisa: 10_000,
    etaDays: 1,
    codSupported: true,
  },
  {
    courier: 'ncm' as const,
    district: zone.district,
    municipality: '',
    zoneCode: zone.ncmBranch,
    deliveryFeePaisa: 10_000,
    etaDays: 2,
    codSupported: true,
  },
]);
