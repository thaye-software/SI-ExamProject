import 'dotenv/config';

import { on } from 'node:events';
import { createServer, type IncomingMessage, STATUS_CODES } from 'node:http';

import { type WebSocket, WebSocketServer } from 'ws';

import { db } from '../database/connection.js';
import { joinChat, leaveChat, sendChatMessage } from './chat.js';
import { type Message, parseMessage } from './input.js';
import { placeOrder } from './orders.js';
import { ApiError, sendError } from './replies.js';

const PING_INTERVAL_MS = 15_000;

const port = Number(process.env.WEBSOCKETS_PORT ?? 8081);
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? `http://localhost:${port}`)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

// A WebSocket starts as a normal HTTP request that asks to be upgraded. Requests that don't ask end up here.
const server = createServer((request, response) => {
    const { status, contentType, body } = refusal(request);
    response.writeHead(status, { 'Content-Type': contentType });
    response.end(body);
});

// Requests that do ask end up here, and become a WebSocket if the only thing missing was the upgrade.
const sockets = new WebSocketServer({ noServer: true });
server.on('upgrade', (request, connection, head) => {
    const { status, contentType, body } = refusal(request);
    if (status === 426 && request.headers.upgrade?.toLowerCase() === 'websocket') {
        sockets.handleUpgrade(request, connection, head, serveClient);
        return;
    }

    // Node gives us the bare connection here instead of a response object, so we write the HTTP ourselves.
    connection.on('error', () => connection.destroy());
    connection.end(
        `HTTP/1.1 ${status} ${STATUS_CODES[status]}\r\n` +
            `Content-Type: ${contentType}\r\n` +
            `Content-Length: ${Buffer.byteLength(body)}\r\n` +
            `Connection: close\r\n\r\n${body}`,
    );
});

function refusal(request: IncomingMessage): { status: number; contentType: string; body: string } {
    const header = headerFromOtherWebPage(request);
    if (header) {
        const error = { code: 'BROWSER_CALL_REJECTED', message: 'Calls from this web page are not accepted', header };
        return { status: 403, contentType: 'application/json', body: JSON.stringify(error) };
    }

    const path = URL.parse(request.url ?? '/', 'http://localhost')?.pathname;
    const found = request.method === 'GET' && path === '/ws';
    return {
        status: found ? 426 : 404, // 426 Upgrade Required
        contentType: 'text/plain; charset=utf-8',
        body: 'Connect with WebSocket to /ws.',
    };
}

// CSRF protection. A browser lets any web page open a WebSocket to any server, and CORS does not apply.
// But the browser always says which page is calling, in headers that the page cannot change.
function headerFromOtherWebPage(request: IncomingMessage): string | undefined {
    const { origin, 'sec-fetch-site': fetchSite } = request.headers;
    if (origin !== undefined) {
        return allowedOrigins.includes(origin) ? undefined : 'origin';
    }
    return [undefined, 'same-origin', 'none'].includes(fetchSite as string | undefined) ? undefined : 'sec-fetch-site';
}

// The life of one client, from connected to disconnected.
async function serveClient(socket: WebSocket): Promise<void> {
    const pings = setInterval(() => socket.ping(), PING_INTERVAL_MS);
    try {
        // One round per message, so a client gets its answers in the order it asked.
        for await (const [data, isBinary] of on(socket, 'message', { close: ['close'] })) {
            if (isBinary) {
                sendError(socket, new ApiError('INVALID_REQUEST', 'Binary frames are not accepted; send a JSON text frame'));
                socket.close(1003, 'Binary frames are not accepted');
            } else {
                await answer(socket, data.toString());
            }
        }
    } catch {
        // The client broke the WebSocket protocol. ws has already closed the socket.
    } finally {
        clearInterval(pings);
        leaveChat(socket);
    }
}

async function answer(socket: WebSocket, text: string): Promise<void> {
    let message: Message | undefined;
    try {
        message = parseMessage(text);
        if (message.type === 'placeOrder') {
            await placeOrder(socket, message);
        } else if (message.type === 'joinChat') {
            await joinChat(socket, message);
        } else if (message.type === 'chatMessage') {
            await sendChatMessage(socket, message);
        } else {
            sendError(socket, new ApiError('INVALID_REQUEST', 'type must be placeOrder, joinChat or chatMessage'));
        }
    } catch (error) {
        sendError(socket, error, message?.requestId);
    }
}

server.listen(port, () => {
    console.log(`Food delivery WebSockets API on ws://localhost:${port}/ws`);
});

function shutDown(): void {
    for (const socket of sockets.clients) {
        socket.close();
    }
    server.close(async () => {
        await db.$disconnect();
        process.exit(0);
    });
}

process.on('SIGINT', shutDown);
process.on('SIGTERM', shutDown);
