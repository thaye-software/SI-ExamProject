import { createHash } from 'node:crypto';

import { connectDatabase, type Database } from './connection.js';
import { requiredEnv } from './env.js';

/** SHARD_0_URL, SHARD_1_URL and SHARD_2_URL from .env. */
export const shardUrls = [requiredEnv('SHARD_0_URL'), requiredEnv('SHARD_1_URL'), requiredEnv('SHARD_2_URL')];

export const shards = shardUrls.map((url) => connectDatabase(url));

/** A customer, with all their orders and chat messages, lives on the shard their id hashes to. */
export function customerShard(customerId: number): Database {
    const hash = createHash('sha256').update(String(customerId)).digest().readUInt32BE(0);
    return shards[hash % shards.length];
}

/**
 * Chat only knows the order id, so the order id says where the order is:
 * shard 0 hands out order ids 1, 4, 7, …, shard 1 hands out 2, 5, 8, … and
 * shard 2 hands out 3, 6, 9, … (set up in database/seed.ts).
 */
export function orderShard(orderId: number): Database {
    return shards[(orderId - 1) % shards.length];
}

export async function disconnectShards(): Promise<void> {
    await Promise.all(shards.map((db) => db.$disconnect()));
}
