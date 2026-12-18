import type { Database } from '../../database/connection.js';
import type { PurchaseOrder as PurchaseOrderRow } from '../../database/generated/prisma/client.js';
import type { PurchaseOrder, PurchaseOrderFields, PurchaseOrderRepository } from './purchaseOrderTypes.js';

export function toPurchaseOrder(row: PurchaseOrderRow): PurchaseOrder {
    return {
        id: row.id,
        buyerOrderNumber: row.buyerOrderNumber,
        shipToSite: row.shipToSite,
        deliveryNote: row.deliveryNote,
    };
}

export class PrismaPurchaseOrderRepository implements PurchaseOrderRepository {
    constructor(private readonly db: Database) {}

    async findById(id: number): Promise<PurchaseOrder | undefined> {
        const row = await this.db.purchaseOrder.findUnique({ where: { id } });
        return row ? toPurchaseOrder(row) : undefined;
    }

    async findAll(): Promise<PurchaseOrder[]> {
        const rows = await this.db.purchaseOrder.findMany({ orderBy: { id: 'asc' } });
        return rows.map(toPurchaseOrder);
    }

    async exists(id: number): Promise<boolean> {
        const row = await this.db.purchaseOrder.findUnique({ where: { id }, select: { id: true } });
        return row !== null;
    }

    async buyerOrderNumberTaken(buyerOrderNumber: string, exceptId?: number): Promise<boolean> {
        const row = await this.db.purchaseOrder.findUnique({ where: { buyerOrderNumber } });
        if (!row) {
            return false;
        }

        return exceptId === undefined || row.id !== exceptId;
    }

    async insert(fields: PurchaseOrderFields): Promise<PurchaseOrder> {
        return toPurchaseOrder(await this.db.purchaseOrder.create({ data: fields }));
    }

    async update(id: number, fields: PurchaseOrderFields): Promise<PurchaseOrder> {
        return toPurchaseOrder(await this.db.purchaseOrder.update({ where: { id }, data: fields }));
    }

    async deleteById(id: number): Promise<void> {
        await this.db.purchaseOrder.delete({ where: { id } });
    }

    async countLines(id: number): Promise<number> {
        return this.db.purchaseOrderLine.count({ where: { purchaseOrderId: id } });
    }
}
