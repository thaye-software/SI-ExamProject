import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ChatServiceImpl } from '../src/chat/chatServiceImpl.js';
import { InMemoryChatRoom } from '../src/chat/inMemoryChatRoom.js';
import type { ChatMessage } from '../src/chat/chatTypes.js';
import { NotFoundError, PermissionError } from '../src/shared/errors.js';
import { FakeChatRepository } from './fakes/fakeChatRepository.js';
import { FakeOrderRepository } from './fakes/fakeOrderRepository.js';

function service() {
    const messages = new FakeChatRepository();
    const orders = new FakeOrderRepository();
    const room = new InMemoryChatRoom();
    return { messages, chat: new ChatServiceImpl(messages, orders, room) };
}

test('unknown order is ORDER_NOT_FOUND', async () => {
    const { chat } = service();
    await assert.rejects(
        () => chat.join({ orderId: 999999, role: 'CUSTOMER', participantId: 1 }, () => undefined),
        (error: unknown) => error instanceof NotFoundError && error.reason === 'ORDER_NOT_FOUND',
    );
});

test('a customer who is not on the order is NOT_A_CHAT_PARTICIPANT', async () => {
    const { chat } = service();
    await assert.rejects(
        () => chat.join({ orderId: 1, role: 'CUSTOMER', participantId: 2 }, () => undefined),
        (error: unknown) => error instanceof PermissionError && error.reason === 'NOT_A_CHAT_PARTICIPANT',
    );
});

test('history is ordered by sentAt then id', async () => {
    const { chat } = service();
    const session = await chat.join({ orderId: 1, role: 'CUSTOMER', participantId: 1 }, () => undefined);
    assert.deepEqual(
        session.history.map((message) => message.id),
        [1, 2],
    );
    session.leave();
});

test('send saves then publishes to listeners', async () => {
    const { chat, messages } = service();
    const received: ChatMessage[] = [];
    const session = await chat.join({ orderId: 1, role: 'CUSTOMER', participantId: 1 }, (message) => received.push(message));
    const saved = await chat.send(session.participant, 'Hi! Is my order on its way?');
    assert.equal(saved.text, 'Hi! Is my order on its way?');
    assert.equal(messages.all().some((message) => message.id === saved.id), true);
    assert.equal(received.at(-1)?.id, saved.id);
    session.leave();
});
