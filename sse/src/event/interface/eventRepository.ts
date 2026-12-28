import type { OrderEvent } from '../eventTypes.js';

export interface EventRepository {
    findAfter(orderId: number, lastEventId: number): Promise<OrderEvent[]>;
    latestId(orderId: number): Promise<number>;
}
