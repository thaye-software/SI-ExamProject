-- The role and the order already say who sent a message.
ALTER TABLE "chat_message" DROP COLUMN "sender_id";
