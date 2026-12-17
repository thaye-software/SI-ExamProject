import type { Database } from '../database/connection.js';
import type { ChatMessage, Courier, Customer, Order } from '../database/generated/prisma/client.js';

export type ShardSnapshot = {
    shard: number;
    customers: Customer[];
    couriers: Courier[];
    orders: Order[];
    chatMessages: ChatMessage[];
};

// Reads every table of one shard. REPEATABLE READ makes all four reads see
// the shard at the same moment, so an order placed halfway through can't show
// up without its customer, or a message without its order.
export function extractShard(db: Database, shard: number): Promise<ShardSnapshot> {
    return db.$transaction(
        async (tx) => ({
            shard,
            customers: await tx.customer.findMany(),
            couriers: await tx.courier.findMany(),
            orders: await tx.order.findMany(),
            chatMessages: await tx.chatMessage.findMany(),
        }),
        { isolationLevel: 'RepeatableRead' },
    );
}
