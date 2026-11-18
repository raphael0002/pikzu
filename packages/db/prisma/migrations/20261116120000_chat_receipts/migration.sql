-- AlterTable
ALTER TABLE "conversations" ADD COLUMN     "buyer_last_delivered_at" TIMESTAMPTZ,
ADD COLUMN     "buyer_last_read_at" TIMESTAMPTZ,
ADD COLUMN     "seller_last_delivered_at" TIMESTAMPTZ,
ADD COLUMN     "seller_last_read_at" TIMESTAMPTZ;

-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "client_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "messages_conversation_id_sender_user_id_client_id_key" ON "messages"("conversation_id", "sender_user_id", "client_id");

