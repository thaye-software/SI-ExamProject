-- CreateTable
CREATE TABLE "purchase_order" (
    "id" SERIAL NOT NULL,
    "buyer_order_number" VARCHAR(30) NOT NULL,
    "ship_to_site" VARCHAR(20) NOT NULL,
    "delivery_note" VARCHAR(200),

    CONSTRAINT "purchase_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_line" (
    "id" SERIAL NOT NULL,
    "purchase_order_id" INTEGER NOT NULL,
    "article_number" VARCHAR(32) NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "purchase_order_line_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_buyer_order_number_key" ON "purchase_order"("buyer_order_number");

-- CreateIndex
CREATE INDEX "purchase_order_line_purchase_order_id_idx" ON "purchase_order_line"("purchase_order_id");

-- AddForeignKey
ALTER TABLE "purchase_order_line" ADD CONSTRAINT "purchase_order_line_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
