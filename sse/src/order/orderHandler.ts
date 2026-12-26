import type { IncomingMessage, ServerResponse } from 'node:http';

import { HttpError } from '../shared/errors.js';
import { isJsonContentType, readJsonBody, writeJson } from '../shared/http.js';
import { parsePositiveId, RequestValidator } from '../shared/validation.js';
import type { OrderService } from './interface/orderService.js';
import { orderPayload, parseOrderStatus } from './orderTypes.js';

const MAX_ITEMS = 20;

export class OrderHandler {
    constructor(private readonly orders: OrderService) {}

    async placeOrder(request: IncomingMessage, response: ServerResponse): Promise<void> {
        requireJson(request);
        const body = await readJsonBody(request);
        const input = validatePlaceOrder(body);
        const order = await this.orders.placeOrder(input);
        writeJson(response, 201, { order: orderPayload(order) });
    }

    async updateStatus(request: IncomingMessage, response: ServerResponse, orderIdRaw: string): Promise<void> {
        requireJson(request);
        const orderId = parsePositiveId('orderId', orderIdRaw);
        const body = await readJsonBody(request);
        const input = validateStatus(body);
        const order = await this.orders.updateStatus(orderId, input.courierId, input.status);
        writeJson(response, 200, { order: orderPayload(order) });
    }
}

function requireJson(request: IncomingMessage): void {
    if (!isJsonContentType(request.headers['content-type'])) {
        throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json');
    }
}

function validatePlaceOrder(body: Record<string, unknown>): {
    customerId: number;
    items: string[];
    deliveryAddress: string;
} {
    const validator = new RequestValidator().positiveId('customerId', body.customerId);

    if (!Array.isArray(body.items) || body.items.length === 0) {
        validator.add('items', 'must contain at least one item');
    } else if (body.items.length > MAX_ITEMS) {
        validator.add('items', `must contain at most ${MAX_ITEMS} items`);
    } else {
        body.items.forEach((item, index) => validator.text(`items[${index}]`, item, 100));
    }

    validator.text('deliveryAddress', body.deliveryAddress, 255);
    validator.throwIfInvalid();

    return {
        customerId: body.customerId as number,
        items: (body.items as string[]).map((item) => item.trim()),
        deliveryAddress: (body.deliveryAddress as string).trim(),
    };
}

function validateStatus(body: Record<string, unknown>): { courierId: number; status: NonNullable<ReturnType<typeof parseOrderStatus>> } {
    const validator = new RequestValidator().positiveId('courierId', body.courierId);
    const status = parseOrderStatus(body.status);
    if (!status) {
        validator.add('status', 'must be PREPARING, PICKED_UP or DELIVERED');
    }
    validator.throwIfInvalid();
    return { courierId: body.courierId as number, status: status! };
}
