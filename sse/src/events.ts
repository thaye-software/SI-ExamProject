import type { IncomingMessage, ServerResponse } from 'node:http';

import { db } from '../database/connection.js';
import type { OrderEvent } from '../database/generated/prisma/client.js';
import { ApiError } from './http.js';
import { MAX_ID, readOrderId, wholeNumber } from './input.js';

const KEEPALIVE_MS = 15_000;

type OpenStream = {
    orderId: number;
    response: ServerResponse;
    receive(event: OrderEvent): void;
};

// Every client that is listening right now.
const openStreams = new Set<OpenStream>();

export function publish(event: OrderEvent): void {
    for (const stream of openStreams) {
        if (stream.orderId === event.orderId) {
            stream.receive(event);
        }
    }
}

export function endAllStreams(): void {
    for (const stream of openStreams) {
        stream.response.end();
    }
}

// GET /orders/{id}/events
export async function streamEvents(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
    const orderId = readOrderId(url);

    const closeAfter = url.searchParams.get('closeAfter');
    const closeAfterSeconds =
        closeAfter === null
            ? undefined
            : wholeNumber('closeAfter', closeAfter, 1, 60, 'must be a whole number of seconds from 1 to 60');

    if (!(await db.order.findUnique({ where: { id: orderId } }))) {
        throw new ApiError(404, 'ORDER_NOT_FOUND', `Order ${orderId} does not exist`);
    }

    // EventSource sends Last-Event-ID by itself when it reconnects after a drop.
    const lastEventId = request.headers['last-event-id']?.toString().trim();
    let lastSentId = lastEventId
        ? wholeNumber('Last-Event-ID', lastEventId, 0, MAX_ID, `must be 0 or a positive integer of at most ${MAX_ID}`)
        : 0;

    if (response.destroyed) {
        return; // The client left during the lookup, so there is nobody to stream to.
    }

    // The input is fine, so the stream starts. These headers and the open response are what make it SSE.
    response.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
    });
    response.write('retry: 3000\n\n');

    const send = (event: OrderEvent): void => {
        if (event.id > lastSentId && !response.writableEnded) {
            writeEvent(response, event.id, event.eventType.toLowerCase(), event.payload);
            lastSentId = event.id;
        }
    };

    // Start listening before reading the database. Events that arrive while we read wait in this list,
    // so none are lost and none overtake the older ones.
    const waiting: OrderEvent[] = [];
    let caughtUp = false;
    const stream: OpenStream = {
        orderId,
        response,
        receive: (event) => (caughtUp ? send(event) : waiting.push(event)),
    };
    openStreams.add(stream);

    const keepalive = setInterval(() => {
        if (!response.writableEnded) {
            response.write(': keepalive\n\n');
        }
    }, KEEPALIVE_MS);
    const closeTimer = closeAfterSeconds && setTimeout(() => response.end(), closeAfterSeconds * 1000);

    response.on('close', () => {
        openStreams.delete(stream);
        clearInterval(keepalive);
        clearTimeout(closeTimer);
    });

    if (lastEventId) {
        // A returning client gets only what it missed.
        const missed = await db.orderEvent.findMany({
            where: { orderId, id: { gt: lastSentId } },
            orderBy: { id: 'asc' },
        });
        missed.forEach(send);
    } else {
        // A new client gets the order and its chat as they are now. The newest event id is read first,
        // so an event saved between the two queries is sent after the snapshot instead of being skipped.
        const newest = await db.orderEvent.findFirst({ where: { orderId }, orderBy: { id: 'desc' } });
        const { chatMessages, ...order } = await db.order.findUniqueOrThrow({
            where: { id: orderId },
            include: { chatMessages: { orderBy: [{ sentAt: 'asc' }, { id: 'asc' }] } },
        });
        lastSentId = newest?.id ?? 0;
        writeEvent(response, lastSentId, 'snapshot', { order, messages: chatMessages });
    }

    waiting.forEach(send);
    caughtUp = true;
}

function writeEvent(response: ServerResponse, id: number, name: string, data: unknown): void {
    response.write(`id: ${id}\nevent: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
}
