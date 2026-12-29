import { db } from '../database/connection.js';
import type { PurchaseOrder } from '../database/generated/prisma/client.js';
import { fault } from './faults.js';
import { integer, optionalText, text, type Input } from './input.js';

export async function createPurchaseOrder(input: Input) {
    const fields = orderFields(input);

    const sameNumber = await db.purchaseOrder.findUnique({ where: { buyerOrderNumber: fields.buyerOrderNumber } });
    if (sameNumber) {
        throw fault('ValidationFault', 'buyerOrderNumber is already used');
    }

    const order = await db.purchaseOrder.create({ data: fields });
    return { id: order.id };
}

export async function getPurchaseOrderById(input: Input) {
    return orderReply(await findOrder(input));
}

export async function listPurchaseOrders() {
    const orders = await db.purchaseOrder.findMany({ orderBy: { id: 'asc' } });
    return { purchaseOrder: orders.map(orderReply) };
}

export async function updatePurchaseOrder(input: Input) {
    const { id } = await findOrder(input);
    const fields = orderFields(input);

    const sameNumber = await db.purchaseOrder.findUnique({ where: { buyerOrderNumber: fields.buyerOrderNumber } });
    if (sameNumber && sameNumber.id !== id) {
        throw fault('ValidationFault', 'buyerOrderNumber is already used');
    }

    await db.purchaseOrder.update({ where: { id }, data: fields });
    return { success: true, message: `Purchase order ${id} updated` };
}

export async function deletePurchaseOrder(input: Input) {
    const { id } = await findOrder(input);

    const lineCount = await db.purchaseOrderLine.count({ where: { purchaseOrderId: id } });
    if (lineCount > 0) {
        throw fault('ConflictFault', `Purchase order ${id} is referenced by ${lineCount} line(s)`);
    }

    await db.purchaseOrder.delete({ where: { id } });
    return { success: true, message: `Purchase order ${id} deleted` };
}

async function findOrder(input: Input): Promise<PurchaseOrder> {
    const id = integer(input, 'id');
    const order = await db.purchaseOrder.findUnique({ where: { id } });
    if (!order) {
        throw fault('NotFoundFault', `Purchase order ${id} does not exist`);
    }
    return order;
}

function orderFields(input: Input) {
    return {
        buyerOrderNumber: text(input, 'buyerOrderNumber', 30),
        shipToSite: text(input, 'shipToSite', 20),
        deliveryNote: optionalText(input, 'deliveryNote', 200),
    };
}

// The WSDL fixes the order of the fields. A missing delivery note is left out, not sent empty.
function orderReply({ id, buyerOrderNumber, shipToSite, deliveryNote }: PurchaseOrder) {
    return { buyerOrderNumber, shipToSite, ...(deliveryNote !== null && { deliveryNote }), id };
}
