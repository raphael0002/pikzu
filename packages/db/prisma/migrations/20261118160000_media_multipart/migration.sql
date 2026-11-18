-- Resumable uploads: the open multipart upload id.
ALTER TABLE "media_assets" ADD COLUMN "multipart_upload_id" TEXT;
