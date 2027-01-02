import type { ShardSnapshot } from './extract.js';
import type { ChatMessage, Courier, Customer, Order } from './generated/prisma/client.js';

export type WarehouseRows = {
    couriers: Courier[];
    customers: Customer[];
    orders: Order[];
    chatMessages: ChatMessage[];
};

// Customers and couriers keep their id, because a UUID is unique across the shards.
// The copies of a courier on the three shards have the same id, so loading all three
// upserts the same row three times.
//
// Orders and chat messages are numbered by their shard, so they get the key "<shard>-<id>",
// and foreign keys point at those keys. A row gets the same key on every run.
export function transform({ shard, customers, couriers, orders, chatMessages }: ShardSnapshot): WarehouseRows {
    const key = (id: number) => `${shard}-${id}`;

    return {
        couriers,
        customers,
        orders: orders.map((order) => ({
            key: key(order.id),
            customerId: order.customerId,
            courierId: order.courierId,
            items: order.items,
            deliveryAddress: order.deliveryAddress,
            createdAt: order.createdAt,
        })),
        chatMessages: chatMessages.map((message) => ({
            key: key(message.id),
            orderKey: key(message.orderId),
            role: message.role,
            text: message.text,
            sentAt: message.sentAt,
        })),
    };
}
