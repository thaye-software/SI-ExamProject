import type { EventListener, OrderEvent } from '../eventTypes.js';

export interface EventHub {
    publish(event: OrderEvent): void;
    subscribe(orderId: number, listener: EventListener): () => void;
}
