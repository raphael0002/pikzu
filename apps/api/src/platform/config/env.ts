import { z } from 'zod';

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');
const optionalString = z
  .string()
  .optional()
  .transform((v) => (v === '' ? undefined : v));
/** Empty strings (as in .env.example) mean "unset", not 0. */
const optionalPositiveInt = z.preprocess(
  (v) => (v === '' ? undefined : v),
  z.coerce.number().int().positive().optional(),
);

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /**
   * How many proxies sit in front of the API (a number), or false. "true" trusts any
   * X-Forwarded-For a client sends, which lets it spoof its IP past rate limits; production
   * refuses it.
   */
  TRUST_PROXY: z
    .string()
    .default('false')
    .transform((v) => (v === 'true' ? true : v === 'false' ? false : Number(v)))
    .refine(
      (v) => typeof v === 'boolean' || (Number.isInteger(v) && v >= 0 && v <= 5),
      'true, false or a hop count 0-5',
    ),
  /** API docs at /docs. Off by default in production (it maps every route). */
  OPENAPI_ENABLED: z.preprocess((v) => (v === '' ? undefined : v), bool.optional()),

  API_PUBLIC_URL: z.url().default('http://localhost:4000'),
  WEB_URL: z.url().default('http://localhost:3000'),
  ADMIN_URL: z.url().default('http://localhost:3001'),

  DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),

  // Auth
  BETTER_AUTH_SECRET: z.string().min(32),
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  /** Comma-separated extra OAuth client ids whose Google ID tokens are accepted (e.g. the Android app's server client id). */
  GOOGLE_ID_TOKEN_AUDIENCES: optionalString,
  AUTH_CHECK_PWNED_PASSWORDS: bool.default(true),

  // Mail
  SMTP_URL: z.string().min(1).default('smtp://localhost:1025'),
  MAIL_FROM: z.string().min(3).default('Pikzu <no-reply@pikzu.local>'),

  // Personal-data encryption. Keys: "version:base64(32 bytes)" comma-separated, first = active.
  FIELD_ENCRYPTION_KEYS: z.string().min(1),
  BLIND_INDEX_KEY: z.string().min(32),

  RATE_LIMIT_MAX_PER_MINUTE: z.coerce.number().int().positive().default(300),
  /**
   * Local development / e2e only: requests from this machine (127.0.0.1, ::1) skip the API and
   * auth rate limits, so test suites from one loopback address don't trip them. Refused in
   * production.
   */
  RATE_LIMIT_ALLOW_LOCAL: bool.default(false),

  // Object storage. `local` = files on disk served by the API (development);
  // `s3` = Cloudflare R2 (or MinIO/any S3 API). Defaults to s3 when credentials are present.
  STORAGE_DRIVER: z.enum(['local', 's3']).optional(),
  STORAGE_LOCAL_DIR: z.string().default('.storage'),
  S3_ENDPOINT: optionalString,
  S3_REGION: z.string().default('auto'),
  S3_ACCESS_KEY_ID: optionalString,
  S3_SECRET_ACCESS_KEY: optionalString,
  S3_FORCE_PATH_STYLE: bool.default(false),
  S3_UPLOADS_BUCKET: z.string().min(3).default('pikzu-uploads'),
  S3_MEDIA_BUCKET: z.string().min(3).default('pikzu-media'),
  /** Public origin for media (R2 custom domain behind Cloudflare cache). Local default: <API_PUBLIC_URL>/v1/storage/media. */
  MEDIA_PUBLIC_BASE_URL: optionalString,
  STORAGE_AUTO_CREATE_BUCKETS: bool.default(false),
  /** Shared secret for storage event notifications (R2 queue consumer / MinIO webhook). */
  STORAGE_WEBHOOK_SECRET: optionalString,

  // Video pipeline
  FFMPEG_PATH: z.string().default('ffmpeg'),
  /** Local ML sidecar (services/ml): CLIP embeddings, speech to text, OCR. Off when unset. */
  ML_URL: z.url().optional(),
  FFPROBE_PATH: z.string().default('ffprobe'),
  /** TTF used for the @shop watermark (no fontconfig dependency). */
  WATERMARK_FONT_FILE: z.string().min(1),

  // Payments. eSewa sandbox credentials are public, so they are safe defaults for dev.
  ESEWA_ENV: z.enum(['sandbox', 'production']).default('sandbox'),
  ESEWA_PRODUCT_CODE: z.string().min(1).default('EPAYTEST'),
  ESEWA_SECRET_KEY: z.string().min(1).default('8gBm/:&EnhH.1/q'),
  KHALTI_ENV: z.enum(['sandbox', 'production']).default('sandbox'),
  KHALTI_SECRET_KEY: optionalString,
  CONNECTIPS_ENV: z.enum(['uat', 'production']).default('uat'),
  CONNECTIPS_MERCHANT_ID: optionalString,
  CONNECTIPS_APP_ID: optionalString,
  CONNECTIPS_APP_NAME: optionalString,
  CONNECTIPS_APP_PASSWORD: optionalString,
  /** Creditor private key PEM, base64-encoded (from the NCHL .pfx). */
  CONNECTIPS_PRIVATE_KEY_PEM_BASE64: optionalString,
  CONNECTIPS_GATEWAY_URL: optionalString,
  CONNECTIPS_VALIDATE_URL: optionalString,

  // Couriers (adapters are enabled only when configured)
  NCM_BASE_URL: z.url().default('https://portal.nepalcanmove.com/api/v1'),
  NCM_API_TOKEN: optionalString,
  NCM_PICKUP_BRANCH: z.string().default('TINKUNE'),
  NCM_WEBHOOK_SECRET: optionalString,
  PATHAO_BASE_URL: z.url().default('https://courier-api-sandbox.pathao.com'),
  PATHAO_CLIENT_ID: optionalString,
  PATHAO_CLIENT_SECRET: optionalString,
  PATHAO_USERNAME: optionalString,
  PATHAO_PASSWORD: optionalString,
  PATHAO_STORE_ID: optionalPositiveInt,
  PATHAO_WEBHOOK_SECRET: optionalString,

  // Observability; each is off until set. Sentry/OTel are read by src/instrument.ts before boot,
  // listed here so a malformed value fails fast. OTEL_* follow the OpenTelemetry env spec
  // (OTEL_TRACES_SAMPLER/_ARG for sampling).
  SENTRY_DSN: optionalString.pipe(z.url().optional()),
  SENTRY_ENVIRONMENT: optionalString,
  OTEL_EXPORTER_OTLP_ENDPOINT: optionalString.pipe(z.url().optional()),
  POSTHOG_API_KEY: optionalString,
  POSTHOG_HOST: z.url().default('https://us.i.posthog.com'),

  // Notifications: FCM HTTP v1 (service account JSON, base64) and Sparrow SMS fallback.
  FCM_PROJECT_ID: optionalString,
  FCM_SERVICE_ACCOUNT_JSON_BASE64: optionalString,
  SPARROW_SMS_TOKEN: optionalString,
  SPARROW_SMS_FROM: z.string().default('Pikzu'),

  // Public business disclosure (E-commerce Act 2081 / DoCSCP listing).
  COMPANY_LEGAL_NAME: z.string().default('Pikzu Pvt. Ltd.'),
  COMPANY_ADDRESS: z.string().default('Kathmandu, Nepal'),
  COMPANY_PAN_VAT: z.string().default('pending-registration'),
  DOCSCP_LISTING_NO: z.string().default('pending-registration'),
  /** Customer support contact: help desk mail and the legally required complaints officer. */
  SUPPORT_OFFICER: z.string().default('Customer Support Officer'),
  SUPPORT_EMAIL: z.email().default('support@pikzu.com'),
  SUPPORT_PHONE: optionalString,

  // Cloudinary: product photos and avatars (signed direct uploads).
  CLOUDINARY_CLOUD_NAME: optionalString,
  CLOUDINARY_API_KEY: optionalString,
  CLOUDINARY_API_SECRET: optionalString,

  // Search
  MEILI_HOST: z.url().default('http://localhost:7700'),
  MEILI_API_KEY: optionalString,
  MEILI_INDEX_PREFIX: z.string().default(''),
});

export type Env = Omit<
  z.infer<typeof envSchema>,
  'STORAGE_DRIVER' | 'MEDIA_PUBLIC_BASE_URL' | 'OPENAPI_ENABLED'
> & {
  OPENAPI_ENABLED: boolean;
  STORAGE_DRIVER: 'local' | 's3';
  MEDIA_PUBLIC_BASE_URL: string;
};

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // Older deployments used GRIEVANCE_* names: still read them.
  const renamed = {
    GRIEVANCE_OFFICER: 'SUPPORT_OFFICER',
    GRIEVANCE_EMAIL: 'SUPPORT_EMAIL',
    GRIEVANCE_PHONE: 'SUPPORT_PHONE',
  } as const;
  source = { ...source };
  for (const [old, now] of Object.entries(renamed)) {
    if (source[now] === undefined && source[old] !== undefined) source[now] = source[old];
  }
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(parsed.error)}`);
  }
  if (
    parsed.data.NODE_ENV === 'production' &&
    parsed.data.ESEWA_ENV === 'production' &&
    parsed.data.ESEWA_PRODUCT_CODE === 'EPAYTEST'
  ) {
    throw new Error('ESEWA_PRODUCT_CODE / ESEWA_SECRET_KEY must be your merchant credentials in production');
  }
  const data = parsed.data;
  const driver = data.STORAGE_DRIVER ?? (data.S3_ACCESS_KEY_ID && data.S3_SECRET_ACCESS_KEY ? 's3' : 'local');
  if (driver === 's3' && (!data.S3_ENDPOINT || !data.S3_ACCESS_KEY_ID || !data.S3_SECRET_ACCESS_KEY)) {
    throw new Error('STORAGE_DRIVER=s3 needs S3_ENDPOINT, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY');
  }
  if (driver === 'local' && data.NODE_ENV === 'production') {
    throw new Error('Local storage is for development only; configure Cloudflare R2 (S3_*) in production');
  }
  if (data.NODE_ENV === 'production' && data.RATE_LIMIT_ALLOW_LOCAL) {
    throw new Error('RATE_LIMIT_ALLOW_LOCAL is for local development only');
  }
  if (data.NODE_ENV === 'production' && data.TRUST_PROXY === true) {
    throw new Error(
      'TRUST_PROXY=true trusts spoofable headers; set the number of proxies in front of the API',
    );
  }
  if (data.NODE_ENV === 'production') assertProductionSecrets(data);
  if (Boolean(parsed.data.GOOGLE_CLIENT_ID) !== Boolean(parsed.data.GOOGLE_CLIENT_SECRET)) {
    throw new Error('GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together');
  }
  return {
    ...data,
    OPENAPI_ENABLED: data.OPENAPI_ENABLED ?? data.NODE_ENV !== 'production',
    STORAGE_DRIVER: driver,
    // Without a public bucket domain (CDN), the API streams media itself (registerS3MediaRoute).
    MEDIA_PUBLIC_BASE_URL:
      data.MEDIA_PUBLIC_BASE_URL ?? `${data.API_PUBLIC_URL.replace(/\/$/, '')}/v1/storage/media`,
  };
}

/** Placeholder-looking values that must never reach production. */
const PLACEHOLDER =
  /change[-_ ]?me|replace|example|placeholder|your[-_ ]|secret[-_ ]?here|^test|password|xxxx/i;
/** The documented eSewa sandbox key (public): fine for dev, fatal in production. */
const ESEWA_SANDBOX_KEY = '8gBm/:&EnhH.1/q';

/** Distinct characters per length: a crude floor that rejects "aaaa…" and "1234…" style secrets. */
function looksRandom(value: string): boolean {
  return new Set(value).size >= Math.min(16, Math.floor(value.length / 2));
}

/**
 * Production refuses to boot with sandbox payments or weak secrets: a sandbox gateway lets
 * anyone "pay" with test wallets, and a guessable secret lets anyone forge sessions,
 * payment launch links or webhooks.
 */
export function assertProductionSecrets(data: z.infer<typeof envSchema>): void {
  const problems: string[] = [];
  const secret = (name: string, value: string | undefined, min = 32) => {
    if (value === undefined) return;
    if (value.length < min) problems.push(`${name} must be at least ${min} characters`);
    else if (PLACEHOLDER.test(value) || !looksRandom(value))
      problems.push(`${name} looks like a placeholder; generate a random value`);
  };
  secret('BETTER_AUTH_SECRET', data.BETTER_AUTH_SECRET);
  secret('BLIND_INDEX_KEY', data.BLIND_INDEX_KEY);
  secret('STORAGE_WEBHOOK_SECRET', data.STORAGE_WEBHOOK_SECRET);
  secret('NCM_WEBHOOK_SECRET', data.NCM_WEBHOOK_SECRET);
  secret('PATHAO_WEBHOOK_SECRET', data.PATHAO_WEBHOOK_SECRET);
  if (PLACEHOLDER.test(data.FIELD_ENCRYPTION_KEYS))
    problems.push('FIELD_ENCRYPTION_KEYS looks like a placeholder');
  if (data.ESEWA_ENV !== 'production') problems.push('ESEWA_ENV must be production');
  if (data.ESEWA_SECRET_KEY === ESEWA_SANDBOX_KEY || data.ESEWA_PRODUCT_CODE === 'EPAYTEST') {
    problems.push('ESEWA_SECRET_KEY / ESEWA_PRODUCT_CODE are the public sandbox values');
  }
  if (data.KHALTI_SECRET_KEY && data.KHALTI_ENV !== 'production')
    problems.push('KHALTI_ENV must be production when Khalti is configured');
  if (data.CONNECTIPS_MERCHANT_ID && data.CONNECTIPS_ENV !== 'production') {
    problems.push('CONNECTIPS_ENV must be production when ConnectIPS is configured');
  }
  if (problems.length) throw new Error(`Unsafe production configuration: ${problems.join('; ')}`);
}
