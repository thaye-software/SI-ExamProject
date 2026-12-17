import type { Warehouse } from './connection.js';
import type { WarehouseRows } from './transform.js';

// Upserts every row by its key: a row from an earlier run is updated, a new
// one is inserted, so running the ETL again never adds a second copy.
//
// The upserts run one after another in one transaction, parents before
// children, so a failed run leaves the warehouse as it was.
export async function load(warehouse: Warehouse, shards: WarehouseRows[]): Promise<void> {
    await warehouse.$transaction([
        ...shards
            .flatMap((rows) => rows.couriers)
            .map((row) => warehouse.courier.upsert({ where: { id: row.id }, create: row, update: row })),
        ...shards
            .flatMap((rows) => rows.customers)
            .map((row) => warehouse.customer.upsert({ where: { key: row.key }, create: row, update: row })),
        ...shards
            .flatMap((rows) => rows.orders)
            .map((row) => warehouse.order.upsert({ where: { key: row.key }, create: row, update: row })),
        ...shards
            .flatMap((rows) => rows.chatMessages)
            .map((row) => warehouse.chatMessage.upsert({ where: { key: row.key }, create: row, update: row })),
    ]);
}
