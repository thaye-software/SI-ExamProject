import 'dotenv/config';

import { createServer, type IncomingMessage, type Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { WebSocket, WebSocketServer, type RawData } from 'ws';

import { connectDatabase, type Database } from '../database/connection.js';
import { ChatHandler, type ChatConnection } from './chat/chatHandler.js';
import { ChatServiceImpl } from './chat/chatServiceImpl.js';
import type { ChatMessage, ChatSession } from './chat/chatTypes.js';
import { InMemoryChatRoom } from './chat/inMemoryChatRoom.js';
import type { ChatRepository } from './chat/interface/chatRepository.js';
import { PrismaChatRepository } from './chat/prismaChatRepository.js';
import type { CourierRepository } from './courier/interface/courierRepository.js';
import { PrismaCourierRepository } from './courier/prismaCourierRepository.js';
import type { CustomerRepository } from './customer/interface/customerRepository.js';
import { PrismaCustomerRepository } from './customer/prismaCustomerRepository.js';
import type { OrderRepository } from './order/interface/orderRepository.js';
import { OrderHandler } from './order/orderHandler.js';
import { OrderServiceImpl } from './order/orderServiceImpl.js';
import { PrismaOrderRepository } from './order/prismaOrderRepository.js';
import { DomainError } from './shared/errors.js';
import { browserCallHeader, browserCallRejectedBody } from './shared/browserCallGuard.js';
import {
    asIncoming,
    binaryFrameError,
    CONNECT_HINT,
    errorFrame,
    invalidJsonError,
    parseJsonFrame,
    requestIdOf,
    unknownTypeError,
} from './shared/messages.js';

export type Repositories = {
    customers: CustomerRepository;
    couriers: CourierRepository;
    orders: OrderRepository;
    chat: ChatRepository;
};

export type StartedServer = {
    port: number;
    close(): Promise<void>;
};

type SocketState = ChatConnection & {
    socket: WebSocket;
    queue: Promise<void>;
    pingTimer: NodeJS.Timeout;
};

const DEFAULT_PING_INTERVAL_MS = 15_000;

export async function start(options: {
    port?: number;
    repositories?: Repositories;
    pingIntervalMs?: number;
} = {}): Promise<StartedServer> {
    const pingIntervalMs = options.pingIntervalMs ?? DEFAULT_PING_INTERVAL_MS;
    let db: Database | undefined;
    let repositories = options.repositories;

    if (!repositories) {
        db = connectDatabase();
        repositories = {
            customers: new PrismaCustomerRepository(db),
            couriers: new PrismaCourierRepository(db),
            orders: new PrismaOrderRepository(db),
            chat: new PrismaChatRepository(db),
        };
    }

    const chatRoom = new InMemoryChatRoom();
    const orderService = new OrderServiceImpl(repositories.orders, repositories.customers, repositories.couriers);
    const chatService = new ChatServiceImpl(repositories.chat, repositories.orders, chatRoom);
    const orderHandler = new OrderHandler(orderService);
    const chatHandler = new ChatHandler(chatService);

    const connections = new Set<SocketState>();
    const httpServer = createServer((request, response) => {
        const header = browserCallHeader(request.headers);
        if (header) {
            const body = JSON.stringify(browserCallRejectedBody(header));
            response.writeHead(403, { 'Content-Type': 'application/json' });
            response.end(body);
            return;
        }

        const url = new URL(request.url ?? '/', 'http://127.0.0.1');
        if (request.method === 'GET' && url.pathname === '/ws') {
            response.writeHead(426, { 'Content-Type': 'text/plain; charset=utf-8' });
            response.end(CONNECT_HINT);
            return;
        }

        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end(CONNECT_HINT);
    });

    const sockets = new WebSocketServer({ noServer: true });

    httpServer.on('upgrade', (request, socket, head) => {
        refuseOrUpgrade(request, socket, head, sockets);
    });

    sockets.on('connection', (socket) => {
        const state = createState(socket, pingIntervalMs);
        connections.add(state);

        socket.on('message', (data, isBinary) => {
            enqueue(state, () => handleFrame(state, data, isBinary, orderHandler, chatHandler));
        });
        socket.on('close', () => {
            clearInterval(state.pingTimer);
            chatHandler.leave(state);
            connections.delete(state);
        });
        socket.on('error', () => {
            clearInterval(state.pingTimer);
        });
    });

    const port = await listen(httpServer, options.port ?? Number(process.env.WEBSOCKETS_PORT ?? 8081));

    return {
        port,
        async close() {
            for (const state of connections) {
                clearInterval(state.pingTimer);
                chatHandler.leave(state);
                state.socket.close();
            }
            connections.clear();
            await closeSockets(sockets);
            await closeHttp(httpServer);
            await db?.$disconnect();
        },
    };
}

function refuseOrUpgrade(
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
    sockets: WebSocketServer,
): void {
    const header = browserCallHeader(request.headers);
    if (header) {
        writeHttp(socket, 403, 'application/json', JSON.stringify(browserCallRejectedBody(header)));
        return;
    }

    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    const upgrade = String(request.headers.upgrade ?? '').toLowerCase();
    if (request.method === 'GET' && url.pathname === '/ws' && upgrade === 'websocket') {
        sockets.handleUpgrade(request, socket, head, (websocket) => {
            sockets.emit('connection', websocket, request);
        });
        return;
    }

    writeHttp(socket, url.pathname === '/ws' ? 426 : 404, 'text/plain; charset=utf-8', CONNECT_HINT);
}

function createState(socket: WebSocket, pingIntervalMs: number): SocketState {
    const state: SocketState = {
        socket,
        session: undefined as ChatSession | undefined,
        joining: false,
        historySent: false,
        pending: [] as ChatMessage[],
        queue: Promise.resolve(),
        pingTimer: setInterval(() => {
            if (socket.readyState === WebSocket.OPEN) {
                socket.ping();
            }
        }, pingIntervalMs),
        send(payload: unknown) {
            if (socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify(payload));
            }
        },
    };
    return state;
}

function enqueue(state: SocketState, task: () => Promise<void>): void {
    state.queue = state.queue.then(task).catch((error: unknown) => {
        console.error(error);
        state.send(errorFrame(error));
    });
}

async function handleFrame(
    state: SocketState,
    data: RawData,
    isBinary: boolean,
    orderHandler: OrderHandler,
    chatHandler: ChatHandler,
): Promise<void> {
    if (isBinary) {
        state.send(binaryFrameError());
        state.socket.close(1003, 'Binary frames are not accepted');
        return;
    }

    const raw = rawToString(data);
    let parsed: unknown;
    try {
        parsed = parseJsonFrame(raw);
    } catch {
        state.send(invalidJsonError());
        return;
    }

    const requestId = requestIdOf(parsed);
    const message = asIncoming(parsed);
    if (!message) {
        state.send(unknownTypeError());
        return;
    }

    try {
        if (message.type === 'placeOrder') {
            state.send(await orderHandler.placeOrder(message));
            return;
        }
        if (message.type === 'joinChat') {
            await chatHandler.join(state, message);
            return;
        }
        await chatHandler.send(state, message);
    } catch (error) {
        if (!(error instanceof DomainError)) {
            console.error(error);
        }
        state.send(errorFrame(error, requestId));
    }
}

function rawToString(data: RawData): string {
    if (typeof data === 'string') {
        return data;
    }
    if (Buffer.isBuffer(data)) {
        return data.toString('utf8');
    }
    if (Array.isArray(data)) {
        return Buffer.concat(data).toString('utf8');
    }
    return Buffer.from(data).toString('utf8');
}

function writeHttp(socket: Duplex, status: number, contentType: string, body: string): void {
    const payload = Buffer.from(body, 'utf8');
    socket.write(
        `HTTP/1.1 ${status} ${statusText(status)}\r\n` +
            `Content-Type: ${contentType}\r\n` +
            `Content-Length: ${payload.length}\r\n` +
            'Connection: close\r\n' +
            '\r\n',
    );
    socket.write(payload);
    socket.destroy();
}

function statusText(status: number): string {
    if (status === 403) return 'Forbidden';
    if (status === 404) return 'Not Found';
    if (status === 426) return 'Upgrade Required';
    return 'Error';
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

function closeSockets(sockets: WebSocketServer): Promise<void> {
    return new Promise((resolve, reject) => {
        sockets.close((error) => (error ? reject(error) : resolve()));
    });
}

async function main(): Promise<void> {
    const started = await start();
    console.log(`Food delivery WebSockets API on ws://localhost:${started.port}/ws`);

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
