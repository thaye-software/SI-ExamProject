import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { OrderEvent } from '../src/event/eventTypes.js';
import { InMemoryEventHub } from '../src/event/inMemoryEventHub.js';

const event: OrderEvent = {
    id: 12,
    orderId: 4,
    eventType: 'CHAT',
    payload: { text: 'Hi' },
    createdAt: new Date(),
};

test('two listeners on one order both receive a publish', () => {
    const hub = new InMemoryEventHub();
    const first: OrderEvent[] = [];
    const second: OrderEvent[] = [];
    hub.subscribe(4, (entry) => first.push(entry));
    hub.subscribe(4, (entry) => second.push(entry));
    hub.publish(event);
    assert.equal(first.length, 1);
    assert.equal(second.length, 1);
});

test('leave stops delivery', () => {
    const hub = new InMemoryEventHub();
    const received: OrderEvent[] = [];
    const leave = hub.subscribe(4, (entry) => received.push(entry));
    leave();
    hub.publish(event);
    assert.equal(received.length, 0);
});
