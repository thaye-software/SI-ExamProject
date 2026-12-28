import type { IncomingMessage, ServerResponse } from 'node:http';

import type { ChatService } from '../chat/interface/chatService.js';
import { chatPayload } from '../chat/chatTypes.js';
import type { OrderRepository } from '../order/interface/orderRepository.js';
import { orderPayload } from '../order/orderTypes.js';
import { NotFoundError } from '../shared/errors.js';
import { writeKeepalive, writeEvent, writeRetry, writeStreamHeaders } from '../shared/sse.js';
import { parseCloseAfter, parseLastEventId, parsePositiveId } from '../shared/validation.js';
import type { OrderEvent } from './eventTypes.js';
import { sseEventName } from './eventTypes.js';
import type { EventHub } from './interface/eventHub.js';
import type { EventRepository } from './interface/eventRepository.js';

export class EventHandler {
    constructor(
        private readonly orders: OrderRepository,
        private readonly chat: ChatService,
        private readonly events: EventRepository,
        private readonly hub: EventHub,
        private readonly keepaliveMs: number,
    ) {}

    async stream(
        request: IncomingMessage,
        response: ServerResponse,
        orderIdRaw: string,
        closeAfterRaw: string | null,
    ): Promise<void> {
        const orderId = parsePositiveId('orderId', orderIdRaw);
        const closeAfterSeconds = parseCloseAfter(closeAfterRaw);
        const order = await this.orders.findById(orderId);
        if (!order) {
            throw new NotFoundError('Order', orderId);
        }

        const lastEventHeader = headerValue(request.headers['last-event-id']);
        const lastEventId = parseLastEventId(lastEventHeader);

        const held: OrderEvent[] = [];
        let live = false;
        let lastSentId = lastEventId ?? 0;
        let closed = false;

        const leave = this.hub.subscribe(orderId, (event) => {
            if (closed) {
                return;
            }
            if (!live) {
                held.push(event);
                return;
            }
            if (event.id > lastSentId) {
                writeOrderEvent(response, event);
                lastSentId = event.id;
            }
        });

        const keepalive = setInterval(() => {
            if (!closed && !response.writableEnded) {
                writeKeepalive(response);
            }
        }, this.keepaliveMs);
        const closeTimer =
            closeAfterSeconds === undefined ? undefined : setTimeout(() => response.end(), closeAfterSeconds * 1000);

        const close = (): void => {
            if (closed) {
                return;
            }
            closed = true;
            clearInterval(keepalive);
            clearTimeout(closeTimer);
            leave();
        };

        request.on('close', close);
        response.on('close', close);

        try {
            writeStreamHeaders(response);
            writeRetry(response);

            if (lastEventId === undefined) {
                const current = (await this.orders.findById(orderId)) ?? order;
                const messages = await this.chat.history(orderId);
                const snapshotId = await this.events.latestId(orderId);
                writeEvent(response, {
                    id: snapshotId,
                    event: 'snapshot',
                    data: {
                        order: orderPayload(current),
                        messages: messages.map(chatPayload),
                    },
                });
                lastSentId = snapshotId;
            } else {
                const missed = await this.events.findAfter(orderId, lastEventId);
                for (const event of missed) {
                    writeOrderEvent(response, event);
                    lastSentId = event.id;
                }
            }

            for (const event of held) {
                if (event.id > lastSentId) {
                    writeOrderEvent(response, event);
                    lastSentId = event.id;
                }
            }
            live = true;
        } catch (error) {
            close();
            if (!response.headersSent) {
                throw error;
            }
            response.end();
        }
    }
}

function writeOrderEvent(response: ServerResponse, event: OrderEvent): void {
    writeEvent(response, {
        id: event.id,
        event: sseEventName(event.eventType),
        data: event.payload,
    });
}

function headerValue(value: string | string[] | undefined): string | undefined {
    if (Array.isArray(value)) {
        return value[0];
    }
    return value;
}
