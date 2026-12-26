import assert from 'node:assert/strict';
import { test } from 'node:test';

import { InMemoryChatRoom } from '../src/chat/inMemoryChatRoom.js';
import type { ChatMessage } from '../src/chat/chatTypes.js';

const message: ChatMessage = {
    id: 5,
    orderId: 1,
    role: 'CUSTOMER',
    senderId: 1,
    text: 'Hi! Is my order on its way?',
    sentAt: new Date('2026-12-25T16:01:00.000Z'),
};

test('two listeners on one order both receive a publish', () => {
    const room = new InMemoryChatRoom();
    const first: ChatMessage[] = [];
    const second: ChatMessage[] = [];
    room.subscribe(1, (published) => first.push(published));
    room.subscribe(1, (published) => second.push(published));
    room.publish(message);
    assert.equal(first.length, 1);
    assert.equal(second.length, 1);
});

test('leave stops delivery', () => {
    const room = new InMemoryChatRoom();
    const received: ChatMessage[] = [];
    const leave = room.subscribe(1, (published) => received.push(published));
    leave();
    room.publish(message);
    assert.equal(received.length, 0);
});
