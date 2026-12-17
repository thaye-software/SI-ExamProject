import type { ShardSnapshot } from './extract.js';
import type { ChatMessage, Courier, Customer, Order } from './generated/prisma/client.js';

export type WarehouseRows = {
    couriers: Courier[];
    customers: Customer[];
    orders: Order[];
    chatMessages: ChatMessage[];
};

// Gives every row of one shard its warehouse key, "<shard>-<id>", and points
// the foreign keys at those keys. A row gets the same key on every run.
//
// Couriers keep their id: the copies on the three shards are the same
// courier, so loading all three upserts the same row three times.
export function transform({ shard, customers, couriers, orders, chatMessages }: ShardSnapshot): WarehouseRows {
    const key = (id: number) => `${shard}-${id}`;

    return {
        couriers,
        customers: customers.map((customer) => ({ key: key(customer.id), name: customer.name })),
        orders: orders.map((order) => ({
            key: key(order.id),
            customerKey: key(order.customerId),
            courierId: order.courierId,
            items: order.items,
            deliveryAddress: order.deliveryAddress,
            createdAt: order.createdAt,
        })),
        chatMessages: chatMessages.map((message) => ({
            key: key(message.id),
            orderKey: key(message.orderId),
            role: message.role,
            senderId: message.senderId,
            text: message.text,
            sentAt: message.sentAt,
        })),
    };
}
