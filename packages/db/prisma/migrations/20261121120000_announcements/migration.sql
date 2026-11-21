-- Scheduled announcements (notices, promos, deals, celebrations) replacing the single notice string.
CREATE TABLE "announcements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" TEXT NOT NULL DEFAULT 'notice',
    "title" VARCHAR(80) NOT NULL,
    "body" VARCHAR(280),
    "image_url" TEXT,
    "cta_label" VARCHAR(24),
    "link_url" TEXT,
    "theme" TEXT NOT NULL DEFAULT 'accent',
    "platforms" TEXT[] DEFAULT ARRAY['web', 'android']::TEXT[],
    "starts_at" TIMESTAMPTZ,
    "ends_at" TIMESTAMPTZ,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "auto_close_seconds" INTEGER NOT NULL DEFAULT 10,
    "frequency" TEXT NOT NULL DEFAULT 'once',
    "dismissible" BOOLEAN NOT NULL DEFAULT true,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "dismissals" INTEGER NOT NULL DEFAULT 0,
    "created_by" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "announcements_active_priority_idx" ON "announcements"("active", "priority" DESC);

-- Carry a live legacy notice over (the setting is a JSON string).
INSERT INTO "announcements" ("kind", "title", "body", "frequency", "created_by")
SELECT 'notice',
       left(n.text, 80),
       NULLIF(left(btrim(substr(n.text, 81)), 280), ''),
       'session',
       s.updated_by
FROM "platform_settings" s
CROSS JOIN LATERAL (SELECT btrim(s.value #>> '{}') AS text) n
WHERE s.key = 'notice' AND jsonb_typeof(s.value) = 'string' AND n.text <> '';
