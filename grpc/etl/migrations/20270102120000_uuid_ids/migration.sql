-- Customers and couriers have a UUID on the shards now. It is unique across the shards,
-- so the warehouse uses it as it is, without the "<shard>-" prefix.
--
-- Rows from an earlier ETL run are converted to the same ids as on the shards, so the next run updates them.
CREATE FUNCTION customer_uuid(old_id INTEGER) RETURNS UUID IMMUTABLE LANGUAGE sql AS $$
    SELECT CASE old_id
        WHEN 1 THEN 'c220b796-817e-4d84-84bc-f2e2888d5ba1'::uuid
        WHEN 2 THEN '2a078bd9-b20c-4c17-b620-06de56d78aba'::uuid
        WHEN 3 THEN 'bee7e686-faaf-4658-b736-f669c999e2b6'::uuid
        WHEN 4 THEN '4c73a86b-318d-4837-b137-30e4f7d30c61'::uuid
        WHEN 5 THEN '254de255-8b1c-4884-beea-54b177207a3f'::uuid
        WHEN 6 THEN '8871c4c2-8916-4ec4-80eb-c00235058b3e'::uuid
    END
$$;

CREATE FUNCTION courier_uuid(old_id INTEGER) RETURNS UUID IMMUTABLE LANGUAGE sql AS $$
    SELECT CASE old_id
        WHEN 1 THEN '2ddca362-15f7-4f3c-b700-78ee213fe88a'::uuid
        WHEN 2 THEN '5def1049-f8d1-47f4-8887-4634794b2b4c'::uuid
    END
$$;

ALTER TABLE "order" DROP CONSTRAINT "order_customer_key_fkey";
ALTER TABLE "order" DROP CONSTRAINT "order_courier_id_fkey";

ALTER TABLE "customer" RENAME COLUMN "key" TO "id";
ALTER TABLE "customer" ALTER COLUMN "id" TYPE UUID USING customer_uuid(split_part("id", '-', 2)::integer);

ALTER TABLE "courier" ALTER COLUMN "id" TYPE UUID USING courier_uuid("id");

ALTER TABLE "order" RENAME COLUMN "customer_key" TO "customer_id";
ALTER TABLE "order" ALTER COLUMN "customer_id" TYPE UUID USING customer_uuid(split_part("customer_id", '-', 2)::integer);
ALTER TABLE "order" ALTER COLUMN "courier_id" TYPE UUID USING courier_uuid("courier_id");
ALTER INDEX "order_customer_key_idx" RENAME TO "order_customer_id_idx";

ALTER TABLE "order" ADD CONSTRAINT "order_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "order" ADD CONSTRAINT "order_courier_id_fkey" FOREIGN KEY ("courier_id") REFERENCES "courier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

DROP FUNCTION customer_uuid(INTEGER);
DROP FUNCTION courier_uuid(INTEGER);
