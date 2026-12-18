import type { Database } from '../../database/connection.js';
import type { PurchaseOrderLine as PurchaseOrderLineRow } from '../../database/generated/prisma/client.js';
import type {
    PurchaseOrderLine,
    PurchaseOrderLineFields,
    PurchaseOrderLineRepository,
} from './purchaseOrderLineTypes.js';

export function toPurchaseOrderLine(row: PurchaseOrderLineRow): PurchaseOrderLine {
    return {
        id: row.id,
        purchaseOrderId: row.purchaseOrderId,
        articleNumber: row.articleNumber,
        quantity: row.quantity,
    };
}

export class PrismaPurchaseOrderLineRepository implements PurchaseOrderLineRepository {
    constructor(private readonly db: Database) {}

    async findById(id: number): Promise<PurchaseOrderLine | undefined> {
        const row = await this.db.purchaseOrderLine.findUnique({ where: { id } });
        return row ? toPurchaseOrderLine(row) : undefined;
    }

    async exists(id: number): Promise<boolean> {
        const row = await this.db.purchaseOrderLine.findUnique({ where: { id }, select: { id: true } });
        return row !== null;
    }

    async insert(fields: PurchaseOrderLineFields): Promise<PurchaseOrderLine> {
        return toPurchaseOrderLine(await this.db.purchaseOrderLine.create({ data: fields }));
    }

    async update(id: number, fields: PurchaseOrderLineFields): Promise<PurchaseOrderLine> {
        return toPurchaseOrderLine(await this.db.purchaseOrderLine.update({ where: { id }, data: fields }));
    }

    async deleteById(id: number): Promise<void> {
        await this.db.purchaseOrderLine.delete({ where: { id } });
    }

    async countByPurchaseOrderId(purchaseOrderId: number): Promise<number> {
        return this.db.purchaseOrderLine.count({ where: { purchaseOrderId } });
    }
}
