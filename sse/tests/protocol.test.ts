import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { start, type Repositories, type StartedServer } from '../src/server.js';
import { FakeChatRepository } from './fakes/fakeChatRepository.js';
import { FakeCourierRepository } from './fakes/fakeCourierRepository.js';
import { FakeCustomerRepository } from './fakes/fakeCustomerRepository.js';
import { FakeEventRepository } from './fakes/fakeEventRepository.js';
import { FakeOrderRepository } from './fakes/fakeOrderRepository.js';

let server: StartedServer;
let repositories: Repositories;
let events: FakeEventRepository;

before(async () => {
    events = new FakeEventRepository();
    const orders = new FakeOrderRepository(events);
    repositories = {
        customers: new FakeCustomerRepository(),
        couriers: new FakeCourierRepository(undefined, orders),
        orders,
        chat: new FakeChatRepository(events),
        events,
    };
    server = await start({ port: 0, repositories, keepaliveMs: 60_000 });
});

after(async () => {
    await server.close();
});

function url(path: string): string {
    return `http://127.0.0.1:${server.port}${path}`;
}

async function post(path: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
    return fetch(url(path), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
    });
}

test('POST /orders returns 201 and status PREPARING', async () => {
    const response = await post('/orders', {
        customerId: 2,
        items: ['Salmon nigiri', 'Miso soup'],
        deliveryAddress: 'Istedgade 18, 1650 København V',
    });
    assert.equal(response.status, 201);
    const body = (await response.json()) as { order: { customerId: number; status: string; items: string[] } };
    assert.equal(body.order.customerId, 2);
    assert.equal(body.order.status, 'PREPARING');
    assert.deepEqual(body.order.items, ['Salmon nigiri', 'Miso soup']);
});

test('POST without Content-Type application/json is 415', async () => {
    const response = await fetch(url('/orders'), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: 'customerId=2',
    });
    assert.equal(response.status, 415);
    const body = (await response.json()) as { code: string };
    assert.equal(body.code, 'UNSUPPORTED_MEDIA_TYPE');
});

test('GET /orders/{id}/events returns 200, text/event-stream and a snapshot', async () => {
    const placed = await post('/orders', {
        customerId: 2,
        items: ['Miso soup'],
        deliveryAddress: 'Istedgade 18',
    });
    const order = ((await placed.json()) as { order: { id: number } }).order;
    const stream = await openStream(`/orders/${order.id}/events`);
    assert.equal(stream.response.status, 200);
    assert.match(stream.response.headers.get('content-type') ?? '', /text\/event-stream/);
    const snapshot = await stream.waitFor('snapshot');
    assert.equal(snapshot.event, 'snapshot');
    assert.equal((snapshot.data as { order: { id: number } }).order.id, order.id);
    stream.abort();
});

test('an open stream receives a later chat event', async () => {
    const placed = await post('/orders', {
        customerId: 2,
        items: ['Miso soup'],
        deliveryAddress: 'Istedgade 18',
    });
    const order = ((await placed.json()) as { order: { id: number } }).order;
    const stream = await openStream(`/orders/${order.id}/events`);
    await stream.waitFor('snapshot');

    const chat = await post(`/orders/${order.id}/messages`, {
        role: 'customer',
        participantId: 2,
        text: 'Hi! Is my order on its way?',
    });
    assert.equal(chat.status, 201);

    const event = await stream.waitFor('chat');
    assert.equal((event.data as { text: string }).text, 'Hi! Is my order on its way?');
    stream.abort();
});

test('Last-Event-ID replay returns missed status and chat events and skips the snapshot', async () => {
    const placed = await post('/orders', {
        customerId: 2,
        items: ['Miso soup'],
        deliveryAddress: 'Istedgade 18',
    });
    const order = ((await placed.json()) as { order: { id: number; courierId: number } }).order;

    const first = await openStream(`/orders/${order.id}/events`);
    const snapshot = await first.waitFor('snapshot');
    first.abort();

    await post(`/orders/${order.id}/status`, { courierId: order.courierId, status: 'PICKED_UP' });
    await post(`/orders/${order.id}/messages`, {
        role: 'customer',
        participantId: 2,
        text: 'On the way?',
    });

    const replay = await openStream(`/orders/${order.id}/events`, { 'Last-Event-ID': String(snapshot.id) });
    const status = await replay.waitFor('status');
    const chat = await replay.waitFor('chat');
    assert.equal(status.event, 'status');
    assert.equal(chat.event, 'chat');
    assert.equal(replay.seen('snapshot'), false);
    replay.abort();
});

test('GET with Origin is 403 BROWSER_CALL_REJECTED and the stream stays closed', async () => {
    const response = await fetch(url('/orders/1/events'), {
        headers: { Origin: 'https://evil.example', Accept: 'text/event-stream' },
    });
    assert.equal(response.status, 403);
    const body = (await response.json()) as { code: string };
    assert.equal(body.code, 'BROWSER_CALL_REJECTED');
});

test('events for an unknown order are 404 ORDER_NOT_FOUND', async () => {
    const response = await fetch(url('/orders/999999/events'));
    assert.equal(response.status, 404);
    const body = (await response.json()) as { code: string };
    assert.equal(body.code, 'ORDER_NOT_FOUND');
});

test('HTML in chat text is 400 and no event is published', async () => {
    const beforeCount = events.all().length;
    const response = await post('/orders/1/messages', {
        role: 'customer',
        participantId: 1,
        text: '<script>alert(1)</script>',
    });
    assert.equal(response.status, 400);
    const body = (await response.json()) as { code: string };
    assert.equal(body.code, 'INVALID_REQUEST');
    assert.equal(events.all().length, beforeCount);
});

test('GET an unknown path is 404', async () => {
    const response = await fetch(url('/'));
    assert.equal(response.status, 404);
    const body = (await response.json()) as { code: string };
    assert.equal(body.code, 'NOT_FOUND');
});

type SseFrame = { id: number; event: string; data: unknown };

async function openStream(path: string, headers: Record<string, string> = {}): Promise<{
    response: Response;
    waitFor(eventName: string): Promise<SseFrame>;
    seen(eventName: string): boolean;
    abort(): void;
}> {
    const controller = new AbortController();
    const response = await fetch(url(path), {
        headers: { Accept: 'text/event-stream', ...headers },
        signal: controller.signal,
    });
    const reader = response.body?.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const frames: SseFrame[] = [];

    const pump = async (): Promise<void> => {
        if (!reader) {
            return;
        }
        while (true) {
            const { done, value } = await reader.read();
            if (done) {
                return;
            }
            buffer += decoder.decode(value, { stream: true });
            let split = buffer.indexOf('\n\n');
            while (split >= 0) {
                const raw = buffer.slice(0, split);
                buffer = buffer.slice(split + 2);
                const frame = parseFrame(raw);
                if (frame) {
                    frames.push(frame);
                }
                split = buffer.indexOf('\n\n');
            }
        }
    };
    void pump().catch(() => undefined);

    return {
        response,
        async waitFor(eventName: string): Promise<SseFrame> {
            const started = Date.now();
            while (Date.now() - started < 5_000) {
                const found = frames.find((frame) => frame.event === eventName);
                if (found) {
                    return found;
                }
                await new Promise((resolve) => setTimeout(resolve, 20));
            }
            throw new Error(`timed out waiting for event ${eventName}`);
        },
        seen(eventName: string): boolean {
            return frames.some((frame) => frame.event === eventName);
        },
        abort() {
            controller.abort();
        },
    };
}

function parseFrame(raw: string): SseFrame | undefined {
    const lines = raw.split('\n');
    const idLine = lines.find((line) => line.startsWith('id: '));
    const eventLine = lines.find((line) => line.startsWith('event: '));
    const dataLine = lines.find((line) => line.startsWith('data: '));
    if (!eventLine || !dataLine) {
        return undefined;
    }
    return {
        id: idLine ? Number(idLine.slice(4)) : 0,
        event: eventLine.slice(7),
        data: JSON.parse(dataLine.slice(6)) as unknown,
    };
}
