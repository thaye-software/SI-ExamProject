-- CreateEnum
CREATE TYPE "ChatRole" AS ENUM ('CUSTOMER', 'COURIER');

-- CreateTable
CREATE TABLE "customer" (
    "key" VARCHAR(24) NOT NULL,
    "name" VARCHAR(100) NOT NULL,

    CONSTRAINT "customer_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "courier" (
    "id" INTEGER NOT NULL,
    "name" VARCHAR(100) NOT NULL,

    CONSTRAINT "courier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order" (
    "key" VARCHAR(24) NOT NULL,
    "customer_key" VARCHAR(24) NOT NULL,
    "courier_id" INTEGER NOT NULL,
    "items" TEXT[],
    "delivery_address" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "order_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "chat_message" (
    "key" VARCHAR(24) NOT NULL,
    "order_key" VARCHAR(24) NOT NULL,
    "role" "ChatRole" NOT NULL,
    "sender_id" INTEGER NOT NULL,
    "text" VARCHAR(500) NOT NULL,
    "sent_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chat_message_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "order_customer_key_idx" ON "order"("customer_key");

-- CreateIndex
CREATE INDEX "order_courier_id_idx" ON "order"("courier_id");

-- CreateIndex
CREATE INDEX "chat_message_order_key_sent_at_idx" ON "chat_message"("order_key", "sent_at");

-- AddForeignKey
ALTER TABLE "order" ADD CONSTRAINT "order_customer_key_fkey" FOREIGN KEY ("customer_key") REFERENCES "customer"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order" ADD CONSTRAINT "order_courier_id_fkey" FOREIGN KEY ("courier_id") REFERENCES "courier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_message" ADD CONSTRAINT "chat_message_order_key_fkey" FOREIGN KEY ("order_key") REFERENCES "order"("key") ON DELETE CASCADE ON UPDATE CASCADE;

