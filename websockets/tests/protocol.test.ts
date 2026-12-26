import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';

import { start, type Repositories, type StartedServer } from '../src/server.js';
import { FakeChatRepository } from './fakes/fakeChatRepository.js';
import { FakeCourierRepository } from './fakes/fakeCourierRepository.js';
import { FakeCustomerRepository } from './fakes/fakeCustomerRepository.js';
import { FakeOrderRepository } from './fakes/fakeOrderRepository.js';

let server: StartedServer;
let repositories: Repositories;

before(async () => {
    const orders = new FakeOrderRepository();
    repositories = {
        customers: new FakeCustomerRepository(),
        couriers: new FakeCourierRepository(undefined, orders),
        orders,
        chat: new FakeChatRepository(),
    };
    server = await start({ port: 0, repositories, pingIntervalMs: 60_000 });
});

after(async () => {
    await server.close();
});

test('GET /ws without Upgrade is 426', async () => {
    const response = await fetch(`http://127.0.0.1:${server.port}/ws`);
    assert.equal(response.status, 426);
    assert.equal(await response.text(), 'Connect with WebSocket to /ws.');
});

test('GET an unknown path is 404', async () => {
    const response = await fetch(`http://127.0.0.1:${server.port}/`);
    assert.equal(response.status, 404);
});

test('handshake with Origin is 403 BROWSER_CALL_REJECTED and no 101', async () => {
    const response = await handshake({
        Origin: 'https://evil.example',
        'Sec-Fetch-Site': 'cross-site',
    });
    assert.equal(response.status, 403);
    const body = JSON.parse(response.body) as { code: string; header: string };
    assert.equal(body.code, 'BROWSER_CALL_REJECTED');
    assert.equal(body.header, 'origin');
});

test('PlaceOrder for customer 2 returns placeOrderResult with the same requestId', async () => {
    const socket = await openSocket();
    const reply = await sendAndWait(socket, {
        type: 'placeOrder',
        requestId: 'p1',
        customerId: 2,
        items: ['Salmon nigiri', 'Miso soup'],
        deliveryAddress: 'Istedgade 18, 1650 København V',
    });
    assert.equal(reply.type, 'placeOrderResult');
    assert.equal(reply.requestId, 'p1');
    const order = reply.order as { customerId: number; items: string[]; courierId: number };
    assert.equal(order.customerId, 2);
    assert.deepEqual(order.items, ['Salmon nigiri', 'Miso soup']);
    assert.equal(order.courierId > 0, true);
    socket.close();
});

test('unknown customer is CUSTOMER_NOT_FOUND', async () => {
    const socket = await openSocket();
    const reply = await sendAndWait(socket, {
        type: 'placeOrder',
        requestId: 'p2',
        customerId: 999999,
        items: ['Miso soup'],
        deliveryAddress: 'Istedgade 18',
    });
    assert.equal(reply.type, 'error');
    assert.equal(reply.code, 'CUSTOMER_NOT_FOUND');
    assert.equal(reply.requestId, 'p2');
    socket.close();
});

test('chatMessage before joinChat is INVALID_REQUEST', async () => {
    const socket = await openSocket();
    const reply = await sendAndWait(socket, { type: 'chatMessage', text: 'Hi' });
    assert.equal(reply.type, 'error');
    assert.equal(reply.code, 'INVALID_REQUEST');
    socket.close();
});

test('two sockets join order 1 and a customer chatMessage arrives on both', async () => {
    const customer = await openSocket();
    const courier = await openSocket();

    const customerHistory = await sendAndWait(customer, {
        type: 'joinChat',
        orderId: 1,
        role: 'customer',
        participantId: 1,
    });
    const courierHistory = await sendAndWait(courier, {
        type: 'joinChat',
        orderId: 1,
        role: 'courier',
        participantId: 1,
    });
    assert.equal(customerHistory.type, 'chatHistory');
    assert.equal(courierHistory.type, 'chatHistory');

    const customerWait = nextMessage(customer);
    const courierWait = nextMessage(courier);
    customer.send(JSON.stringify({ type: 'chatMessage', text: 'Hi! Is my order on its way?' }));
    const [customerEcho, courierCopy] = await Promise.all([customerWait, courierWait]);
    assert.equal(customerEcho.type, 'chatMessage');
    assert.equal(courierCopy.type, 'chatMessage');
    assert.equal((customerEcho.message as { text: string }).text, 'Hi! Is my order on its way?');
    assert.equal((courierCopy.message as { senderId: number }).senderId, 1);

    customer.close();
    courier.close();
});

test('a binary frame is INVALID_REQUEST and close 1003', async () => {
    const socket = await openSocket();
    const replyWait = nextMessage(socket);
    const closeWait = new Promise<number>((resolve) => {
        socket.once('close', (code) => resolve(code));
    });
    socket.send(Buffer.from([1, 2, 3]));
    const reply = await replyWait;
    assert.equal(reply.type, 'error');
    assert.equal(reply.code, 'INVALID_REQUEST');
    assert.equal(await closeWait, 1003);
});

test('invalid JSON is INVALID_REQUEST and the socket stays open', async () => {
    const socket = await openSocket();
    const reply = await sendRawAndWait(socket, '{');
    assert.equal(reply.type, 'error');
    assert.equal(reply.code, 'INVALID_REQUEST');
    assert.equal(reply.message, 'Message must be JSON');
    assert.equal(socket.readyState, WebSocket.OPEN);
    socket.close();
});

function handshake(headers: Record<string, string>): Promise<{ status: number; body: string }> {
    return new Promise((resolve, reject) => {
        const request = httpRequest(
            {
                host: '127.0.0.1',
                port: server.port,
                path: '/ws',
                headers: {
                    Connection: 'Upgrade',
                    Upgrade: 'websocket',
                    'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
                    'Sec-WebSocket-Version': '13',
                    ...headers,
                },
            },
            (response) => {
                const chunks: Buffer[] = [];
                response.on('data', (chunk) => chunks.push(chunk as Buffer));
                response.on('end', () => {
                    resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') });
                });
            },
        );
        request.on('upgrade', (_response, socket) => {
            socket.destroy();
            reject(new Error('handshake upgraded; expected HTTP 403'));
        });
        request.on('error', reject);
        request.end();
    });
}

function openSocket(): Promise<WebSocket> {
    return new Promise((resolve, reject) => {
        const socket = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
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
        socket.once('error', (error) => {
            clearTimeout(timer);
            reject(error);
        });
    });
}

async function sendAndWait(socket: WebSocket, payload: unknown): Promise<Record<string, unknown>> {
    const wait = nextMessage(socket);
    socket.send(JSON.stringify(payload));
    return wait;
}

async function sendRawAndWait(socket: WebSocket, payload: string): Promise<Record<string, unknown>> {
    const wait = nextMessage(socket);
    socket.send(payload);
    return wait;
}
