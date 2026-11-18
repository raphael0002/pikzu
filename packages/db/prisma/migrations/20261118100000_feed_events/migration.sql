-- Impression / engagement log for ranking and experiments.
CREATE TABLE "feed_events" (
    "id" BIGSERIAL NOT NULL,
    "user_id" TEXT,
    "viewer_key" TEXT NOT NULL,
    "listing_id" UUID NOT NULL,
    "event" TEXT NOT NULL,
    "surface" TEXT NOT NULL DEFAULT 'feed',
    "position" INTEGER,
    "variant" TEXT,
    "watched_ms" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "feed_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "feed_events_created_at_idx" ON "feed_events"("created_at");
CREATE INDEX "feed_events_listing_id_event_idx" ON "feed_events"("listing_id", "event");
