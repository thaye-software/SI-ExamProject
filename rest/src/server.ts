import 'dotenv/config';

import { readFileSync } from 'node:fs';

import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, { type FastifyRequest } from 'fastify';

import { db } from '../database/connection.js';
import { getClub, listClubs } from './clubs.js';
import { getFixture, listFixtures } from './fixtures.js';
import {
    createMatchReport,
    deleteMatchReport,
    getMatchReport,
    listMatchReports,
    replaceMatchReport,
} from './matchReports.js';
import { ApiError, sendError } from './replies.js';
import { createToken, deleteToken, revokedTokens } from './tokens.js';

const port = Number(process.env.REST_PORT ?? 3000);
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? `http://localhost:${port}`)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

const app = Fastify({ logger: true, bodyLimit: 32 * 1024 });

// Helmet sets the usual security headers. The Content-Security-Policy is set below, for the API only,
// because the strict one would stop Swagger UI from loading its scripts.
await app.register(helmet, { contentSecurityPolicy: false });
await app.register(rateLimit, { global: false });
await app.register(swagger, { mode: 'static', specification: { path: 'openapi.yaml', baseDir: process.cwd() } });
await app.register(swaggerUi, { routePrefix: '/documentation' });

// CSRF protection, part 1: a body must be application/json, anything else gets 415. An HTML form cannot send
// JSON, and a script on another site needs the browser's permission first (a CORS preflight).
app.removeContentTypeParser('text/plain');

// Runs before every request to the API.
app.addHook('onRequest', async (request, reply) => {
    if (request.url !== '/api/v1' && !request.url.startsWith('/api/v1/')) return;
    reply.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    reply.header('Vary', 'Origin');

    refuseOtherWebPages(request);

    const origin = request.headers.origin;
    if (!origin) return;
    reply.header('Access-Control-Allow-Origin', origin);
    reply.header('Access-Control-Expose-Headers', 'Location');

    // The browser asks for permission with OPTIONS before it sends the real call.
    if (request.method === 'OPTIONS') {
        reply.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
        reply.header('Access-Control-Allow-Headers', 'Authorization, Content-Type');
        return reply.code(204).send();
    }
});

// CSRF protection, part 2: the browser says which page is calling, in headers that the page cannot change.
function refuseOtherWebPages(request: FastifyRequest): void {
    const { origin, 'sec-fetch-site': fetchSite } = request.headers;
    let header;
    if (origin !== undefined) {
        header = allowedOrigins.includes(origin) ? undefined : 'origin';
    } else if (![undefined, 'same-origin', 'none'].includes(fetchSite as string | undefined)) {
        header = 'sec-fetch-site';
    }
    if (header) {
        const message = `Calls from this web page are not accepted (${header} header)`;
        throw new ApiError(403, 'BROWSER_CALL_REJECTED', 'Browser request rejected', message);
    }
}

app.setErrorHandler(sendError);
app.setNotFoundHandler(() => {
    throw new ApiError(404, 'ROUTE_NOT_FOUND', 'Route not found', 'The requested route does not exist');
});

app.get('/health', async () => ({ status: 'ok' }));

const openapi = readFileSync('openapi.yaml', 'utf8');
app.get('/openapi.yaml', async (_request, reply) => reply.type('application/yaml').send(openapi));

// The entry point of the API. A client can follow links from here and never has to build a URL itself (HATEOAS).
app.get('/api/v1', async () => ({
    name: 'Community Football League REST API',
    version: '1.0.0',
    _links: {
        clubs: { href: '/api/v1/clubs?page=1&size=10' },
        fixtures: { href: '/api/v1/fixtures?page=1&size=10' },
        matchReports: { href: '/api/v1/match-reports?page=1&size=10' },
        tokens: { href: '/api/v1/auth/tokens', method: 'POST' },
        documentation: { href: '/documentation/' },
    },
}));

app.post('/api/v1/auth/tokens', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, createToken);
app.delete('/api/v1/auth/tokens/:tokenId', deleteToken);

app.get('/api/v1/clubs', listClubs);
app.get('/api/v1/clubs/:id', getClub);

app.get('/api/v1/fixtures', listFixtures);
app.get('/api/v1/fixtures/:id', getFixture);

app.get('/api/v1/match-reports', listMatchReports);
app.get('/api/v1/match-reports/:id', getMatchReport);
app.post('/api/v1/match-reports', createMatchReport);
app.put('/api/v1/match-reports/:id', replaceMatchReport);
app.delete('/api/v1/match-reports/:id', deleteMatchReport);

await revokedTokens.connect();
await app.listen({ port, host: '0.0.0.0' });
app.log.info(`Community Football League REST API on http://localhost:${port}/api/v1`);

async function shutDown(): Promise<void> {
    await app.close();
    await db.$disconnect();
    await revokedTokens.quit();
    process.exit(0);
}

process.on('SIGINT', shutDown);
process.on('SIGTERM', shutDown);
