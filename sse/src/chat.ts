import type { IncomingMessage, ServerResponse } from 'node:http';

import { db } from '../database/connection.js';
import { publish } from './events.js';
import { ApiError, sendJson } from './http.js';
import { readBody, readOrderId } from './input.js';

// POST /orders/{id}/messages
export async function sendMessage(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
    const orderId = readOrderId(url);
    const body = await readBody(request);
    const senderId = body.id('participantId');
    const role = body.oneOf('role', ['CUSTOMER', 'COURIER'], 'must be customer or courier');
    const text = body.text('text', 500);
    body.throwIfInvalid();

    const order = await db.order.findUnique({ where: { id: orderId } });
    if (!order) {
        throw new ApiError(404, 'ORDER_NOT_FOUND', `Order ${orderId} does not exist`);
    }

    // Only the customer and the courier on this order may write in its chat.
    const [participantId, title] = role === 'CUSTOMER' ? [order.customerId, 'Customer'] : [order.courierId, 'Courier'];
    if (senderId !== participantId) {
        throw new ApiError(403, 'NOT_A_CHAT_PARTICIPANT', `${title} ${senderId} is not part of order ${orderId}`);
    }

    // The message and its event are saved together, so a client that reconnects can always replay it.
    const { message, event } = await db.$transaction(async (tx) => {
        const message = await tx.chatMessage.create({ data: { orderId, role, senderId, text } });
        const event = await tx.orderEvent.create({ data: { orderId, eventType: 'CHAT', payload: message } });
        return { message, event };
    });

    publish(event);
    sendJson(response, 201, { message });
}
