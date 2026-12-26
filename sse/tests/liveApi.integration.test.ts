import 'dotenv/config';

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { connectDatabase, type Database } from '../database/connection.js';
import { start, type StartedServer } from '../src/server.js';

let db: Database;
let server: StartedServer;

before(async () => {
    db = connectDatabase();
    server = await start({ port: 0, keepaliveMs: 60_000 });
});

after(async () => {
    await server.close();
    await db.$disconnect();
});

function url(path: string): string {
    return `http://127.0.0.1:${server.port}${path}`;
}

test('POST /orders, stream, status, chat, Last-Event-ID, then read the rows', async () => {
    const placed = await fetch(url('/orders'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            customerId: 2,
            items: ['Salmon nigiri', 'Miso soup'],
            deliveryAddress: 'Istedgade 18, 1650 København V',
        }),
    });
    assert.equal(placed.status, 201);
    const order = ((await placed.json()) as { order: { id: number; courierId: number } }).order;

    const storedOrder = await db.order.findUnique({ where: { id: order.id } });
    assert.equal(storedOrder?.customerId, 2);
    assert.equal(storedOrder?.status, 'PREPARING');

    const first = await openStream(url(`/orders/${order.id}/events`));
    const snapshot = await first.waitFor('snapshot');
    first.abort();

    const status = await fetch(url(`/orders/${order.id}/status`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courierId: order.courierId, status: 'PICKED_UP' }),
    });
    assert.equal(status.status, 200);

    const chat = await fetch(url(`/orders/${order.id}/messages`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            role: 'customer',
            participantId: 2,
            text: 'Hi! Is my order on its way?',
        }),
    });
    assert.equal(chat.status, 201);

    const replay = await openStream(url(`/orders/${order.id}/events`), { 'Last-Event-ID': String(snapshot.id) });
    await replay.waitFor('status');
    await replay.waitFor('chat');
    replay.abort();

    const orderRow = await db.$queryRaw<Array<{ id: number; status: string }>>`SELECT id, status FROM "order" WHERE id = ${order.id}`;
    assert.equal(orderRow[0]?.status, 'PICKED_UP');

    const messages = await db.chatMessage.findMany({ where: { orderId: order.id } });
    assert.equal(
        messages.some((row: { text: string; senderId: number }) => row.text === 'Hi! Is my order on its way?' && row.senderId === 2),
        true,
    );

    const events = await db.orderEvent.findMany({ where: { orderId: order.id }, orderBy: { id: 'asc' } });
    assert.equal(events.some((row: { eventType: string }) => row.eventType === 'ORDER'), true);
    assert.equal(events.some((row: { eventType: string }) => row.eventType === 'STATUS'), true);
    assert.equal(events.some((row: { eventType: string }) => row.eventType === 'CHAT'), true);
});

type SseFrame = { id: number; event: string; data: unknown };

async function openStream(target: string, headers: Record<string, string> = {}): Promise<{
    waitFor(eventName: string): Promise<SseFrame>;
    abort(): void;
}> {
    const controller = new AbortController();
    const response = await fetch(target, {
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
                const eventLine = raw.split('\n').find((line) => line.startsWith('event: '));
                const dataLine = raw.split('\n').find((line) => line.startsWith('data: '));
                const idLine = raw.split('\n').find((line) => line.startsWith('id: '));
                if (eventLine && dataLine) {
                    frames.push({
                        id: idLine ? Number(idLine.slice(4)) : 0,
                        event: eventLine.slice(7),
                        data: JSON.parse(dataLine.slice(6)) as unknown,
                    });
                }
                split = buffer.indexOf('\n\n');
            }
        }
    };
    void pump().catch(() => undefined);

    return {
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
        abort() {
            controller.abort();
        },
    };
}
