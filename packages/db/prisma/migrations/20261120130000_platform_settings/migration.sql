-- Admin service switches and the site-wide notice (defaults live in the API).
CREATE TABLE "platform_settings" (
  "key" TEXT NOT NULL,
  "value" JSONB NOT NULL,
  "updated_by" TEXT,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("key")
);
