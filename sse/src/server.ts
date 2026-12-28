import 'dotenv/config';

import { createServer, type IncomingMessage, type Server as HttpServer, type ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { connectDatabase } from '../database/connection.js';
import { ChatHandler } from './chat/chatHandler.js';
import { ChatServiceImpl } from './chat/chatServiceImpl.js';
import { PrismaChatRepository } from './chat/prismaChatRepository.js';
import { PrismaCourierRepository } from './courier/prismaCourierRepository.js';
import { PrismaCustomerRepository } from './customer/prismaCustomerRepository.js';
import { EventHandler } from './event/eventHandler.js';
import { InMemoryEventHub } from './event/inMemoryEventHub.js';
import { PrismaEventRepository } from './event/prismaEventRepository.js';
import { OrderHandler } from './order/orderHandler.js';
import { OrderServiceImpl } from './order/orderServiceImpl.js';
import { PrismaOrderRepository } from './order/prismaOrderRepository.js';
import { allowedOrigins, browserCallRejectedBody, rejectedHeader } from './shared/browserCallGuard.js';
import { HttpError } from './shared/errors.js';
import { UNKNOWN_PATH_MESSAGE, writeError, writeJson } from './shared/http.js';

type StartedServer = {
    port: number;
    close(): Promise<void>;
};

const KEEPALIVE_MS = 15_000;

type Route =
    | { kind: 'placeOrder' }
    | { kind: 'status'; orderId: string }
    | { kind: 'messages'; orderId: string }
    | { kind: 'events'; orderId: string };

async function start(): Promise<StartedServer> {
    const db = connectDatabase();
    const customers = new PrismaCustomerRepository(db);
    const couriers = new PrismaCourierRepository(db);
    const orders = new PrismaOrderRepository(db);
    const chat = new PrismaChatRepository(db);
    const events = new PrismaEventRepository(db);

    const hub = new InMemoryEventHub();
    const orderService = new OrderServiceImpl(orders, customers, couriers, hub);
    const chatService = new ChatServiceImpl(chat, orders, hub);
    const orderHandler = new OrderHandler(orderService);
    const chatHandler = new ChatHandler(chatService);
    const eventHandler = new EventHandler(orders, chatService, events, hub, KEEPALIVE_MS);

    const port = Number(process.env.SSE_PORT ?? 8090);
    const origins = allowedOrigins(port);
    const openStreams = new Set<ServerResponse>();
    const httpServer = createServer((request, response) => {
        response.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
        response.setHeader('X-Content-Type-Options', 'nosniff');
        if (!acceptOrigin(request, response, origins)) return;
        void handleRequest(request, response, orderHandler, chatHandler, eventHandler, openStreams);
    });

    await listen(httpServer, port);

    return {
        port,
        async close() {
            for (const stream of openStreams) {
                stream.end();
            }
            openStreams.clear();
            await closeHttp(httpServer);
            await db.$disconnect();
        },
    };
}

function acceptOrigin(request: IncomingMessage, response: ServerResponse, origins: ReadonlySet<string>): boolean {
    const origin = request.headers.origin;
    response.setHeader('Vary', 'Origin');
    const header = rejectedHeader(origin, request.headers['sec-fetch-site'] as string | undefined, origins);
    if (header) {
        writeJson(response, 403, browserCallRejectedBody(header));
        return false;
    }
    if (!origin) return true;

    response.setHeader('Access-Control-Allow-Origin', origin);
    if (request.method !== 'OPTIONS') return true;
    response.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, POST',
        'Access-Control-Allow-Headers': 'Content-Type, Last-Event-ID',
    });
    response.end();
    return false;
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
        await eventHandler.stream(request, response, route.orderId, url.searchParams.get('closeAfter'));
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

function listen(server: HttpServer, port: number): Promise<void> {
    return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, () => {
            server.off('error', reject);
            resolve();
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
