import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ChatServiceImpl } from '../src/chat/chatServiceImpl.js';
import type { OrderEvent } from '../src/event/eventTypes.js';
import { InMemoryEventHub } from '../src/event/inMemoryEventHub.js';
import { NotFoundError, PermissionError } from '../src/shared/errors.js';
import { FakeChatRepository } from './fakes/fakeChatRepository.js';
import { FakeEventRepository } from './fakes/fakeEventRepository.js';
import { FakeOrderRepository } from './fakes/fakeOrderRepository.js';

function service() {
    const events = new FakeEventRepository();
    const messages = new FakeChatRepository(events);
    const orders = new FakeOrderRepository(events);
    const hub = new InMemoryEventHub();
    return { messages, events, hub, chat: new ChatServiceImpl(messages, orders, hub) };
}

test('unknown order is ORDER_NOT_FOUND', async () => {
    const { chat } = service();
    await assert.rejects(
        () => chat.send({ orderId: 999999, role: 'CUSTOMER', participantId: 1 }, 'Hi'),
        (error: unknown) => error instanceof NotFoundError && error.reason === 'ORDER_NOT_FOUND',
    );
});

test('a customer who is not on the order is NOT_A_CHAT_PARTICIPANT', async () => {
    const { chat } = service();
    await assert.rejects(
        () => chat.send({ orderId: 1, role: 'CUSTOMER', participantId: 2 }, 'Hi'),
        (error: unknown) => error instanceof PermissionError && error.reason === 'NOT_A_CHAT_PARTICIPANT',
    );
});

test('history is ordered by sentAt then id', async () => {
    const { chat } = service();
    const history = await chat.history(1);
    assert.deepEqual(
        history.map((message) => message.id),
        [1, 2],
    );
});

test('send saves then appends a CHAT event then publishes', async () => {
    const { chat, messages, events, hub } = service();
    const received: OrderEvent[] = [];
    const leave = hub.subscribe(1, (event) => received.push(event));
    const saved = await chat.send({ orderId: 1, role: 'CUSTOMER', participantId: 1 }, 'Hi! Is my order on its way?');
    assert.equal(saved.text, 'Hi! Is my order on its way?');
    assert.equal(messages.all().some((message) => message.id === saved.id), true);
    assert.equal(events.all().some((event) => event.eventType === 'CHAT' && event.payload.id === saved.id), true);
    assert.equal(received.at(-1)?.eventType, 'CHAT');
    leave();
});
