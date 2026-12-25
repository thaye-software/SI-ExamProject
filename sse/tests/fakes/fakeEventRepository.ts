import type { EventRepository } from '../../src/event/interface/eventRepository.js';
import type { NewOrderEvent, OrderEvent } from '../../src/event/eventTypes.js';

export class FakeEventRepository implements EventRepository {
    private nextId = 1;
    private events: OrderEvent[] = [];

    constructor(seed: OrderEvent[] = []) {
        this.events = seed.map((event) => ({ ...event, payload: { ...event.payload } }));
        this.nextId = this.events.reduce((max, event) => Math.max(max, event.id), 0) + 1;
    }

    async append(event: NewOrderEvent): Promise<OrderEvent> {
        const saved: OrderEvent = {
            id: this.nextId,
            ...event,
            payload: { ...event.payload },
            createdAt: new Date(),
        };
        this.nextId += 1;
        this.events.push(saved);
        return { ...saved, payload: { ...saved.payload } };
    }

    async findAfter(orderId: number, lastEventId: number): Promise<OrderEvent[]> {
        return this.events
            .filter((event) => event.orderId === orderId && event.id > lastEventId)
            .sort((left, right) => left.id - right.id)
            .map((event) => ({ ...event, payload: { ...event.payload } }));
    }

    async latestId(orderId: number): Promise<number> {
        return this.events
            .filter((event) => event.orderId === orderId)
            .reduce((max, event) => Math.max(max, event.id), 0);
    }

    all(): OrderEvent[] {
        return this.events.map((event) => ({ ...event, payload: { ...event.payload } }));
    }
}
