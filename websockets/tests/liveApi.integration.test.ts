import 'dotenv/config';

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';

import { connectDatabase, type Database } from '../database/connection.js';
import { start, type StartedServer } from '../src/server.js';

let db: Database;
let server: StartedServer;

before(async () => {
    db = connectDatabase();
    server = await start({ port: 0, pingIntervalMs: 60_000 });
});

after(async () => {
    await server.close();
    await db.$disconnect();
});

test('PlaceOrder, joinChat and chatMessage write rows to order and chat_message', async () => {
    const socket = await openSocket(server.port);
    const placed = await sendAndWait(socket, {
        type: 'placeOrder',
        requestId: 'live-1',
        customerId: 2,
        items: ['Salmon nigiri', 'Miso soup'],
        deliveryAddress: 'Istedgade 18, 1650 København V',
    });
    assert.equal(placed.type, 'placeOrderResult');
    const order = placed.order as { id: number; courierId: number };

    const storedOrder = await db.order.findUnique({ where: { id: order.id } });
    assert.equal(storedOrder?.customerId, 2);
    assert.equal(storedOrder?.deliveryAddress, 'Istedgade 18, 1650 København V');

    const history = await sendAndWait(socket, {
        type: 'joinChat',
        orderId: order.id,
        role: 'customer',
        participantId: 2,
    });
    assert.equal(history.type, 'chatHistory');

    const echoed = await sendAndWait(socket, {
        type: 'chatMessage',
        text: 'Hi! Is my order on its way?',
    });
    assert.equal(echoed.type, 'chatMessage');

    const rows = await db.chatMessage.findMany({ where: { orderId: order.id } });
    assert.equal(
        rows.some((row: { text: string; senderId: number }) => row.text === 'Hi! Is my order on its way?' && row.senderId === 2),
        true,
    );
    socket.close();
});

function openSocket(port: number): Promise<WebSocket> {
    return new Promise((resolve, reject) => {
        const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
        socket.once('open', () => resolve(socket));
        socket.once('error', reject);
    });
}

function nextMessage(socket: WebSocket): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timed out waiting for a WebSocket message')), 5_000);
        socket.once('message', (data) => {
            clearTimeout(timer);
            resolve(JSON.parse(String(data)) as Record<string, unknown>);
        });
    });
}

async function sendAndWait(socket: WebSocket, payload: unknown): Promise<Record<string, unknown>> {
    const wait = nextMessage(socket);
    socket.send(JSON.stringify(payload));
    return wait;
}
