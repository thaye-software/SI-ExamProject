import 'dotenv/config';

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import { db } from '../database/connection.js';
import { sendMessage } from './chat.js';
import { endAllStreams, streamEvents } from './events.js';
import { ApiError, sendError } from './http.js';
import { placeOrder, updateStatus } from './orders.js';

const port = Number(process.env.SSE_PORT ?? 8090);
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? `http://localhost:${port}`)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

const routes = [
    { method: 'POST', path: /^\/orders$/, handle: placeOrder },
    { method: 'POST', path: /^\/orders\/[^/]+\/status$/, handle: updateStatus },
    { method: 'POST', path: /^\/orders\/[^/]+\/messages$/, handle: sendMessage },
    { method: 'GET', path: /^\/orders\/[^/]+\/events$/, handle: streamEvents },
];

const server = createServer((request, response) => {
    handleRequest(request, response).catch((error: unknown) => sendError(response, error));
});

async function handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
    response.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Vary', 'Origin');

    refuseOtherWebPages(request);

    const origin = request.headers.origin;
    if (origin) {
        response.setHeader('Access-Control-Allow-Origin', origin);
        // The browser asks for permission with OPTIONS before it sends the real call.
        if (request.method === 'OPTIONS') {
            response.writeHead(204, {
                'Access-Control-Allow-Methods': 'GET, POST',
                'Access-Control-Allow-Headers': 'Content-Type, Last-Event-ID',
            });
            response.end();
            return;
        }
    }

    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    const route = routes.find((candidate) => candidate.path.test(url.pathname));
    if (!route) {
        throw new ApiError(
            404,
            'NOT_FOUND',
            'Use POST /orders, POST /orders/{id}/status, POST /orders/{id}/messages, or GET /orders/{id}/events',
        );
    }
    if (request.method !== route.method) {
        throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed');
    }

    // Also CSRF protection: an HTML form cannot send application/json.
    const mediaType = request.headers['content-type']?.split(';')[0].trim().toLowerCase();
    if (route.method === 'POST' && mediaType !== 'application/json') {
        throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json');
    }

    await route.handle(request, response, url);
}

// CSRF protection. The browser adds these headers itself, so a web page cannot hide where a call comes from.
// Postman and curl send neither.
function refuseOtherWebPages(request: IncomingMessage): void {
    const { origin, 'sec-fetch-site': fetchSite = 'none' } = request.headers;
    const message = 'Calls from this web page are not accepted';

    if (origin !== undefined && !allowedOrigins.includes(origin)) {
        throw new ApiError(403, 'BROWSER_CALL_REJECTED', message, { header: 'origin' });
    }
    if (origin === undefined && fetchSite !== 'none' && fetchSite !== 'same-origin') {
        throw new ApiError(403, 'BROWSER_CALL_REJECTED', message, { header: 'sec-fetch-site' });
    }
}

function shutDown(): void {
    endAllStreams();
    server.close(async () => {
        await db.$disconnect();
        process.exit(0);
    });
}

process.on('SIGINT', shutDown);
process.on('SIGTERM', shutDown);

server.listen(port, () => console.log(`Food delivery SSE API on http://localhost:${port}`));
