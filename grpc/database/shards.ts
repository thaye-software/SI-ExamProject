import { createHash } from 'node:crypto';

import { connectDatabase, type Database } from './connection.js';
import { requiredEnv } from './env.js';

export const SHARD_COUNT = 3;

/** A customer, with all their orders and chat messages, lives on the shard their id hashes to. */
export function shardForCustomer(customerId: number): number {
    return createHash('sha256').update(String(customerId)).digest().readUInt32BE(0) % SHARD_COUNT;
}

/**
 * Chat only knows the order id, so the order id says where the order is:
 * shard 0 hands out order ids 1, 4, 7, …, shard 1 hands out 2, 5, 8, … and
 * shard 2 hands out 3, 6, 9, … (set up in database/seed.ts).
 */
export function shardForOrder(orderId: number): number {
    return (orderId - 1) % SHARD_COUNT;
}

export class ShardRouter {
    constructor(readonly all: Database[]) {}

    forCustomer(customerId: number): Database {
        return this.all[shardForCustomer(customerId)];
    }

    forOrder(orderId: number): Database {
        return this.all[shardForOrder(orderId)];
    }

    async disconnect(): Promise<void> {
        await Promise.all(this.all.map((db) => db.$disconnect()));
    }
}

/** SHARD_0_URL, SHARD_1_URL and SHARD_2_URL from .env. */
export function shardUrls(): string[] {
    return Array.from({ length: SHARD_COUNT }, (_, shard) => requiredEnv(`SHARD_${shard}_URL`));
}

export function connectShards(): ShardRouter {
    return new ShardRouter(shardUrls().map((url) => connectDatabase(url)));
}
