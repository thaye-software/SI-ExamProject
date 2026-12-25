import 'dotenv/config';

import { createServer, type IncomingMessage, type Server as HttpServer, type ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { connectDatabase, type Database } from '../database/connection.js';
import { ChatHandler } from './chat/chatHandler.js';
import { ChatServiceImpl } from './chat/chatServiceImpl.js';
import type { ChatRepository } from './chat/interface/chatRepository.js';
import { PrismaChatRepository } from './chat/prismaChatRepository.js';
import type { CourierRepository } from './courier/interface/courierRepository.js';
import { PrismaCourierRepository } from './courier/prismaCourierRepository.js';
import type { CustomerRepository } from './customer/interface/customerRepository.js';
import { PrismaCustomerRepository } from './customer/prismaCustomerRepository.js';
import { EventHandler } from './event/eventHandler.js';
import { InMemoryEventHub } from './event/inMemoryEventHub.js';
import type { EventRepository } from './event/interface/eventRepository.js';
import { PrismaEventRepository } from './event/prismaEventRepository.js';
import type { OrderRepository } from './order/interface/orderRepository.js';
import { OrderHandler } from './order/orderHandler.js';
import { OrderServiceImpl } from './order/orderServiceImpl.js';
import { PrismaOrderRepository } from './order/prismaOrderRepository.js';
import { browserCallHeader, browserCallRejectedBody } from './shared/browserCallGuard.js';
import { HttpError } from './shared/errors.js';
import { UNKNOWN_PATH_MESSAGE, writeError, writeJson } from './shared/http.js';

export type Repositories = {
    customers: CustomerRepository;
    couriers: CourierRepository;
    orders: OrderRepository;
    chat: ChatRepository;
    events: EventRepository;
};

export type StartedServer = {
    port: number;
    close(): Promise<void>;
};

const DEFAULT_KEEPALIVE_MS = 15_000;

type Route =
    | { kind: 'placeOrder' }
    | { kind: 'status'; orderId: string }
    | { kind: 'messages'; orderId: string }
    | { kind: 'events'; orderId: string };

export async function start(options: {
    port?: number;
    repositories?: Repositories;
    keepaliveMs?: number;
} = {}): Promise<StartedServer> {
    const keepaliveMs = options.keepaliveMs ?? DEFAULT_KEEPALIVE_MS;
    let db: Database | undefined;
    let repositories = options.repositories;

    if (!repositories) {
        db = connectDatabase();
        repositories = {
            customers: new PrismaCustomerRepository(db),
            couriers: new PrismaCourierRepository(db),
            orders: new PrismaOrderRepository(db),
            chat: new PrismaChatRepository(db),
            events: new PrismaEventRepository(db),
        };
    }

    const hub = new InMemoryEventHub();
    const orderService = new OrderServiceImpl(
        repositories.orders,
        repositories.customers,
        repositories.couriers,
        hub,
    );
    const chatService = new ChatServiceImpl(repositories.chat, repositories.orders, hub);
    const orderHandler = new OrderHandler(orderService);
    const chatHandler = new ChatHandler(chatService);
    const eventHandler = new EventHandler(
        repositories.orders,
        chatService,
        repositories.events,
        hub,
        keepaliveMs,
    );

    const openStreams = new Set<ServerResponse>();
    const httpServer = createServer((request, response) => {
        void handleRequest(request, response, orderHandler, chatHandler, eventHandler, openStreams);
    });

    const port = await listen(httpServer, options.port ?? Number(process.env.SSE_PORT ?? 8090));

    return {
        port,
        async close() {
            for (const stream of openStreams) {
                stream.end();
            }
            openStreams.clear();
            await closeHttp(httpServer);
            await db?.$disconnect();
        },
    };
}

async function handleRequest(
    request: IncomingMessage,
    response: ServerResponse,
    orderHandler: OrderHandler,
    chatHandler: ChatHandler,
    eventHandler: EventHandler,
    openStreams: Set<ServerResponse>,
): Promise<void> {
    try {
        const header = browserCallHeader(request.headers);
        if (header) {
            writeJson(response, 403, browserCallRejectedBody(header));
            return;
        }

        const url = new URL(request.url ?? '/', 'http://127.0.0.1');
        const route = matchRoute(url.pathname);
        const method = request.method ?? 'GET';

        if (!route) {
            if (isKnownPath(url.pathname)) {
                throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed');
            }
            throw new HttpError(404, 'NOT_FOUND', UNKNOWN_PATH_MESSAGE);
        }

        if (route.kind === 'placeOrder') {
            if (method !== 'POST') {
                throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed');
            }
            await orderHandler.placeOrder(request, response);
            return;
        }
        if (route.kind === 'status') {
            if (method !== 'POST') {
                throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed');
            }
            await orderHandler.updateStatus(request, response, route.orderId);
            return;
        }
        if (route.kind === 'messages') {
            if (method !== 'POST') {
                throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed');
            }
            await chatHandler.send(request, response, route.orderId);
            return;
        }

        if (method !== 'GET') {
            throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed');
        }
        openStreams.add(response);
        response.on('close', () => openStreams.delete(response));
        await eventHandler.stream(request, response, route.orderId);
    } catch (error) {
        if (!response.headersSent) {
            writeError(response, error);
            return;
        }
        console.error(error);
        response.end();
    }
}

function matchRoute(pathname: string): Route | undefined {
    if (pathname === '/orders') {
        return { kind: 'placeOrder' };
    }
    const match = pathname.match(/^\/orders\/([^/]+)\/(status|messages|events)$/);
    if (!match) {
        return undefined;
    }
    const orderId = match[1] ?? '';
    const action = match[2];
    if (action === 'status') {
        return { kind: 'status', orderId };
    }
    if (action === 'messages') {
        return { kind: 'messages', orderId };
    }
    return { kind: 'events', orderId };
}

function isKnownPath(pathname: string): boolean {
    return pathname === '/orders' || /^\/orders\/[^/]+\/(status|messages|events)$/.test(pathname);
}

function listen(server: HttpServer, port: number): Promise<number> {
    return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, () => {
            server.off('error', reject);
            const address = server.address();
            resolve(typeof address === 'object' && address ? address.port : port);
        });
    });
}

function closeHttp(server: HttpServer): Promise<void> {
    return new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
    });
}

async function main(): Promise<void> {
    const started = await start();
    console.log(`Food delivery SSE API on http://localhost:${started.port}`);

    const shutdown = (): void => {
        void started.close().then(() => process.exit(0));
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
}

function isExecutedDirectly(): boolean {
    const entry = process.argv[1];
    if (!entry) {
        return false;
    }
    return path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url));
}

if (isExecutedDirectly()) {
    main().catch((error: unknown) => {
        console.error(error);
        process.exitCode = 1;
    });
}
