import type { PurchaseOrderLineRepository } from '../purchaseOrderLine/purchaseOrderLineTypes.js';
import { fault } from '../shared/faults.js';
import { requireId, text } from '../shared/validation.js';
import type {
    PurchaseOrder,
    PurchaseOrderFields,
    PurchaseOrderRepository,
    PurchaseOrderResponse,
} from './purchaseOrderTypes.js';

const BUYER_ORDER_NUMBER_MAX = 30;
const SHIP_TO_SITE_MAX = 20;
const DELIVERY_NOTE_MAX = 200;

export function createPurchaseOrderService({
    orders,
    lines,
}: {
    orders: PurchaseOrderRepository;
    lines: PurchaseOrderLineRepository;
}) {
    async function CreatePurchaseOrder(args: unknown): Promise<{ id: number }> {
        const fields = validatePurchaseOrderFields(args);
        await assertBuyerOrderNumberAvailable(fields.buyerOrderNumber);
        const created = await orders.insert(fields);
        return { id: created.id };
    }

    async function GetPurchaseOrderById(args: unknown): Promise<PurchaseOrderResponse> {
        const id = requireId(readField(args, 'id'), 'id');
        return toResponse(await requirePurchaseOrder(id));
    }

    async function ListPurchaseOrders(_args: unknown): Promise<{ purchaseOrder: PurchaseOrderResponse[] }> {
        const listed = await orders.findAll();
        return { purchaseOrder: listed.map(toResponse) };
    }

    async function UpdatePurchaseOrder(args: unknown): Promise<{ success: true; message: string }> {
        const id = requireId(readField(args, 'id'), 'id');
        await requirePurchaseOrder(id);
        const fields = validatePurchaseOrderFields(args);
        await assertBuyerOrderNumberAvailable(fields.buyerOrderNumber, id);
        await orders.update(id, fields);
        return { success: true, message: `Purchase order ${id} updated` };
    }

    async function DeletePurchaseOrder(args: unknown): Promise<{ success: true; message: string }> {
        const id = requireId(readField(args, 'id'), 'id');
        await requirePurchaseOrder(id);
        const lineCount = await lines.countByPurchaseOrderId(id);
        if (lineCount > 0) {
            throw fault('ConflictFault', `Purchase order ${id} is referenced by ${lineCount} line(s)`);
        }

        await orders.deleteById(id);
        return { success: true, message: `Purchase order ${id} deleted` };
    }

    async function requirePurchaseOrder(id: number): Promise<PurchaseOrder> {
        const order = await orders.findById(id);
        if (!order) {
            throw fault('NotFoundFault', `Purchase order ${id} does not exist`);
        }

        return order;
    }

    async function assertBuyerOrderNumberAvailable(buyerOrderNumber: string, exceptId?: number): Promise<void> {
        if (await orders.buyerOrderNumberTaken(buyerOrderNumber, exceptId)) {
            throw fault('ValidationFault', 'buyerOrderNumber is already used');
        }
    }

    return {
        CreatePurchaseOrder,
        GetPurchaseOrderById,
        ListPurchaseOrders,
        UpdatePurchaseOrder,
        DeletePurchaseOrder,
    };
}

export function validatePurchaseOrderFields(args: unknown): PurchaseOrderFields {
    return {
        buyerOrderNumber: text(readField(args, 'buyerOrderNumber'), 'buyerOrderNumber', BUYER_ORDER_NUMBER_MAX),
        shipToSite: text(readField(args, 'shipToSite'), 'shipToSite', SHIP_TO_SITE_MAX),
        deliveryNote: optionalDeliveryNote(readField(args, 'deliveryNote')),
    };
}

export function toResponse(order: PurchaseOrder): PurchaseOrderResponse {
    if (order.deliveryNote === null) {
        return {
            buyerOrderNumber: order.buyerOrderNumber,
            shipToSite: order.shipToSite,
            id: order.id,
        };
    }

    return {
        buyerOrderNumber: order.buyerOrderNumber,
        shipToSite: order.shipToSite,
        deliveryNote: order.deliveryNote,
        id: order.id,
    };
}

function optionalDeliveryNote(value: unknown): string | null {
    if (value === undefined || value === null) {
        return null;
    }

    if (typeof value === 'string' && value.trim() === '') {
        return null;
    }

    return text(value, 'deliveryNote', DELIVERY_NOTE_MAX);
}

function readField(args: unknown, field: string): unknown {
    if (typeof args !== 'object' || args === null) {
        return undefined;
    }

    return (args as Record<string, unknown>)[field];
}
