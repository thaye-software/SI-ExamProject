import type { WebSocket } from 'ws';

import { db } from '../database/connection.js';
import type { Message } from './input.js';
import { ApiError, send } from './replies.js';

// { "type": "placeOrder", "requestId", "customerId", "items", "deliveryAddress" }
export async function placeOrder(socket: WebSocket, message: Message): Promise<void> {
    const requestId = message.exactText('requestId', 64);
    const customerId = message.id('customerId');
    const items = message.textList('items', 20, 100);
    const deliveryAddress = message.text('deliveryAddress', 255);
    message.throwIfInvalid();

    const customer = await db.customer.findUnique({ where: { id: customerId } });
    if (!customer) {
        throw new ApiError('CUSTOMER_NOT_FOUND', `Customer ${customerId} does not exist`);
    }

    // The courier with the fewest orders delivers it. A tie goes to the lowest courier id.
    const courier = await db.courier.findFirst({ orderBy: [{ orders: { _count: 'asc' } }, { id: 'asc' }] });
    if (!courier) {
        throw new ApiError('NO_COURIER_AVAILABLE', 'There are no couriers to deliver the order');
    }

    const order = await db.order.create({ data: { customerId, courierId: courier.id, items, deliveryAddress } });

    // A WebSocket has no built-in link between a question and its answer, so the reply repeats the requestId.
    send(socket, { type: 'placeOrderResult', requestId, order });
}
