import { db } from '../database/connection.js';
import type { PurchaseOrderLine } from '../database/generated/prisma/client.js';
import { fault } from './faults.js';
import { integer, text, type Input } from './input.js';

export async function createPurchaseOrderLine(input: Input) {
    const fields = await lineFields(input);
    const line = await db.purchaseOrderLine.create({ data: fields });
    return { id: line.id };
}

export async function getPurchaseOrderLineById(input: Input) {
    const { id, purchaseOrderId, articleNumber, quantity } = await findLine(input);
    return { purchaseOrderId, articleNumber, quantity, id }; // the WSDL fixes this order
}

export async function updatePurchaseOrderLine(input: Input) {
    const { id } = await findLine(input);
    const fields = await lineFields(input);
    await db.purchaseOrderLine.update({ where: { id }, data: fields });
    return { success: true, message: `Purchase order line ${id} updated` };
}

export async function deletePurchaseOrderLine(input: Input) {
    const { id } = await findLine(input);
    await db.purchaseOrderLine.delete({ where: { id } });
    return { success: true, message: `Purchase order line ${id} deleted` };
}

async function findLine(input: Input): Promise<PurchaseOrderLine> {
    const id = integer(input, 'id');
    const line = await db.purchaseOrderLine.findUnique({ where: { id } });
    if (!line) {
        throw fault('NotFoundFault', `Purchase order line ${id} does not exist`);
    }
    return line;
}

// Checks the fields of a line, including that the purchase order it belongs to exists.
async function lineFields(input: Input) {
    const purchaseOrderId = integer(input, 'purchaseOrderId');
    const articleNumber = text(input, 'articleNumber', 32);
    const quantity = integer(input, 'quantity');
    if (quantity < 1 || quantity > 9999) {
        throw fault('ValidationFault', 'quantity must be between 1 and 9999');
    }

    const order = await db.purchaseOrder.findUnique({ where: { id: purchaseOrderId } });
    if (!order) {
        throw fault('ValidationFault', `Purchase order ${purchaseOrderId} does not exist`);
    }
    return { purchaseOrderId, articleNumber, quantity };
}
