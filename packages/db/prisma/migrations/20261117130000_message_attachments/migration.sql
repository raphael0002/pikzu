-- Chat photo attachments.
ALTER TABLE "messages" ADD COLUMN "attachments" TEXT[] DEFAULT ARRAY[]::TEXT[];
