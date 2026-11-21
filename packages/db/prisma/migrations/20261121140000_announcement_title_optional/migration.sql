-- An image-only promo needs no title.
ALTER TABLE "announcements" ALTER COLUMN "title" DROP NOT NULL;
