import type { PurchaseOrderRepository } from '../purchaseOrder/purchaseOrderTypes.js';
import { fault } from '../shared/faults.js';
import { requireId, text } from '../shared/validation.js';
import type {
    PurchaseOrderLine,
    PurchaseOrderLineFields,
    PurchaseOrderLineRepository,
    PurchaseOrderLineResponse,
} from './purchaseOrderLineTypes.js';

const ARTICLE_NUMBER_MAX = 32;
const QUANTITY_MIN = 1;
const QUANTITY_MAX = 9999;

export function createPurchaseOrderLineService({
    lines,
    orders,
}: {
    lines: PurchaseOrderLineRepository;
    orders: PurchaseOrderRepository;
}) {
    async function CreatePurchaseOrderLine(args: unknown): Promise<{ id: number }> {
        const fields = validatePurchaseOrderLineFields(args);
        await requireExistingPurchaseOrder(fields.purchaseOrderId);
        const created = await lines.insert(fields);
        return { id: created.id };
    }

    async function GetPurchaseOrderLineById(args: unknown): Promise<PurchaseOrderLineResponse> {
        const id = requireId(readField(args, 'id'), 'id');
        return toResponse(await requirePurchaseOrderLine(id));
    }

    async function UpdatePurchaseOrderLine(args: unknown): Promise<{ success: true; message: string }> {
        const id = requireId(readField(args, 'id'), 'id');
        await requirePurchaseOrderLine(id);
        const fields = validatePurchaseOrderLineFields(args);
        await requireExistingPurchaseOrder(fields.purchaseOrderId);
        await lines.update(id, fields);
        return { success: true, message: `Purchase order line ${id} updated` };
    }

    async function DeletePurchaseOrderLine(args: unknown): Promise<{ success: true; message: string }> {
        const id = requireId(readField(args, 'id'), 'id');
        await requirePurchaseOrderLine(id);
        await lines.deleteById(id);
        return { success: true, message: `Purchase order line ${id} deleted` };
    }

    async function requirePurchaseOrderLine(id: number): Promise<PurchaseOrderLine> {
        const line = await lines.findById(id);
        if (!line) {
            throw fault('NotFoundFault', `Purchase order line ${id} does not exist`);
        }

        return line;
    }

    async function requireExistingPurchaseOrder(purchaseOrderId: number): Promise<void> {
        if (!(await orders.exists(purchaseOrderId))) {
            throw fault('ValidationFault', `Purchase order ${purchaseOrderId} does not exist`);
        }
    }

    return {
        CreatePurchaseOrderLine,
        GetPurchaseOrderLineById,
        UpdatePurchaseOrderLine,
        DeletePurchaseOrderLine,
    };
}

export function validatePurchaseOrderLineFields(args: unknown): PurchaseOrderLineFields {
    return {
        purchaseOrderId: requireId(readField(args, 'purchaseOrderId'), 'purchaseOrderId'),
        articleNumber: text(readField(args, 'articleNumber'), 'articleNumber', ARTICLE_NUMBER_MAX),
        quantity: requireQuantity(readField(args, 'quantity')),
    };
}

export function toResponse(line: PurchaseOrderLine): PurchaseOrderLineResponse {
    return {
        purchaseOrderId: line.purchaseOrderId,
        articleNumber: line.articleNumber,
        quantity: line.quantity,
        id: line.id,
    };
}

function requireQuantity(value: unknown): number {
    const quantity = requireId(value, 'quantity');
    if (quantity < QUANTITY_MIN || quantity > QUANTITY_MAX) {
        throw fault('ValidationFault', `quantity must be between ${QUANTITY_MIN} and ${QUANTITY_MAX}`);
    }

    return quantity;
}

function readField(args: unknown, field: string): unknown {
    if (typeof args !== 'object' || args === null) {
        return undefined;
    }

    return (args as Record<string, unknown>)[field];
}
