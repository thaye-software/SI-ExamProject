import type { EventListener, OrderEvent } from './eventTypes.js';
import type { EventHub } from './interface/eventHub.js';

export class InMemoryEventHub implements EventHub {
    private readonly listeners = new Map<number, Set<EventListener>>();

    publish(event: OrderEvent): void {
        for (const listener of this.listeners.get(event.orderId) ?? []) {
            listener(event);
        }
    }

    subscribe(orderId: number, listener: EventListener): () => void {
        const listeners = this.listeners.get(orderId) ?? new Set<EventListener>();
        listeners.add(listener);
        this.listeners.set(orderId, listeners);

        return () => {
            listeners.delete(listener);
            if (listeners.size === 0) {
                this.listeners.delete(orderId);
            }
        };
    }
}
