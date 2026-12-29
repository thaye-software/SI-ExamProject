import type { IncomingMessage, ServerResponse } from 'node:http';

import { db } from '../database/connection.js';
import { publish } from './events.js';
import { ApiError, sendJson } from './http.js';
import { readBody, readOrderId } from './input.js';

const NEXT_STATUS = { PREPARING: 'PICKED_UP', PICKED_UP: 'DELIVERED', DELIVERED: 'nothing' };

// POST /orders
export async function placeOrder(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const body = await readBody(request);
    const customerId = body.id('customerId');
    const items = body.textList('items', 20, 100);
    const deliveryAddress = body.text('deliveryAddress', 255);
    body.throwIfInvalid();

    const customer = await db.customer.findUnique({ where: { id: customerId } });
    if (!customer) {
        throw new ApiError(404, 'CUSTOMER_NOT_FOUND', `Customer ${customerId} does not exist`);
    }

    // The courier with the fewest orders delivers it. A tie goes to the lowest courier id.
    const courier = await db.courier.findFirst({ orderBy: [{ orders: { _count: 'asc' } }, { id: 'asc' }] });
    if (!courier) {
        throw new ApiError(409, 'NO_COURIER_AVAILABLE', 'There are no couriers to deliver the order');
    }

    // The order and its event are saved together, so a client that reconnects can always replay it.
    const { order, event } = await db.$transaction(async (tx) => {
        const order = await tx.order.create({ data: { customerId, courierId: courier.id, items, deliveryAddress } });
        const event = await tx.orderEvent.create({ data: { orderId: order.id, eventType: 'ORDER', payload: order } });
        return { order, event };
    });

    publish(event);
    sendJson(response, 201, { order });
}

// POST /orders/{id}/status
export async function updateStatus(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
    const orderId = readOrderId(url);
    const body = await readBody(request);
    const courierId = body.id('courierId');
    const status = body.oneOf('status', ['PREPARING', 'PICKED_UP', 'DELIVERED'], 'must be PREPARING, PICKED_UP or DELIVERED');
    body.throwIfInvalid();

    const current = await db.order.findUnique({ where: { id: orderId } });
    if (!current) {
        throw new ApiError(404, 'ORDER_NOT_FOUND', `Order ${orderId} does not exist`);
    }
    if (current.courierId !== courierId) {
        throw new ApiError(403, 'NOT_THE_ASSIGNED_COURIER', `Courier ${courierId} is not assigned to order ${orderId}`);
    }
    if (NEXT_STATUS[current.status] !== status) {
        throw new ApiError(
            409,
            'INVALID_STATUS_TRANSITION',
            `Order ${orderId} cannot move from ${current.status} to ${status}`,
        );
    }

    const { order, event } = await db.$transaction(async (tx) => {
        const order = await tx.order.update({ where: { id: orderId }, data: { status } });
        const payload = { orderId, status, courierId, changedAt: new Date() };
        const event = await tx.orderEvent.create({ data: { orderId, eventType: 'STATUS', payload } });
        return { order, event };
    });

    publish(event);
    sendJson(response, 200, { order });
}
