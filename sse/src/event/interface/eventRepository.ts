import type { NewOrderEvent, OrderEvent } from '../eventTypes.js';

export interface EventRepository {
    append(event: NewOrderEvent): Promise<OrderEvent>;
    findAfter(orderId: number, lastEventId: number): Promise<OrderEvent[]>;
    latestId(orderId: number): Promise<number>;
}
