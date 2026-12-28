import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, { type FastifyInstance } from 'fastify';

import type { Database } from '../database/connection.js';
import type { AuthService } from './auth/authService.js';
import type { TokenVerifier } from './auth/tokenVerifier.js';
import { rejectedHeader } from './shared/browserCallGuard.js';
import { ApiError, badRequest, sendProblem } from './shared/errors.js';
import { registerAuthRoutes } from './routes/authRoutes.js';
import { registerClubRoutes } from './routes/clubRoutes.js';
import { registerFixtureRoutes } from './routes/fixtureRoutes.js';
import { registerMatchReportRoutes } from './routes/matchReportRoutes.js';

export type AppDependencies = {
    db: Database;
    authService: AuthService;
    tokenVerifier: TokenVerifier;
    allowedOrigins: ReadonlySet<string>;
};


function frameworkClientError(error: unknown): ApiError | undefined {
    const status = (error as { statusCode?: unknown } | null)?.statusCode;
    if (typeof status !== 'number' || status < 400 || status > 499) return undefined;
    if (status === 413) return new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Payload too large', 'The request body must be at most 32 KiB');
    if (status === 415) return new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported media type', 'Content-Type must be application/json');
    if (status === 429) return new ApiError(429, 'TOO_MANY_REQUESTS', 'Too many requests', 'Too many requests; try again later');
    return badRequest('The request could not be read; a body must be valid JSON');
}

export async function buildApp({ db, authService, tokenVerifier, allowedOrigins }: AppDependencies): Promise<FastifyInstance> {
    const app = Fastify({ logger: true, bodyLimit: 32 * 1024 });
    app.decorateRequest('auth', null);

    await app.register(helmet, { contentSecurityPolicy: false });
    await app.register(rateLimit, { global: false });
    await app.register(swagger, {
        mode: 'static',
        specification: { path: 'openapi.yaml', baseDir: process.cwd() },
    });
    await app.register(swaggerUi, { routePrefix: '/documentation' });

    app.addHook('onRequest', async (request, reply) => {
        if (request.url !== '/api/v1' && !request.url.startsWith('/api/v1/')) return;
        reply.header('Vary', 'Origin');
        const origin = request.headers.origin;
        const header = rejectedHeader(origin, request.headers['sec-fetch-site'] as string | undefined, allowedOrigins);
        if (header) {
            throw new ApiError(
                403,
                'BROWSER_CALL_REJECTED',
                'Browser request rejected',
                `Calls from this web page are not accepted (${header} header)`,
            );
        }
        if (!origin) return;

        reply.header('Access-Control-Allow-Origin', origin);
        reply.header('Access-Control-Expose-Headers', 'Location');
        if (request.method === 'OPTIONS') {
            return reply
                .header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE')
                .header('Access-Control-Allow-Headers', 'Authorization, Content-Type')
                .code(204)
                .send();
        }
    });

    // Requiring JSON prevents form submissions from being used to invoke a
    // state-changing endpoint, and ensures Fastify parses one expected format.
    // Match-report DELETE has no body; token DELETE requires JSON only when a
    // refresh token is supplied.
    app.addHook('preValidation', async (request) => {
        if (!request.url.startsWith('/api/v1/')) return;
        const mutatingWithBody = ['POST', 'PUT', 'PATCH'].includes(request.method);
        const deleteWithBody =
            request.method === 'DELETE' &&
            ((typeof request.headers['content-length'] === 'string' && request.headers['content-length'] !== '0') ||
                request.headers['transfer-encoding'] != null);
        if (!mutatingWithBody && !deleteWithBody) return;
        const contentType = request.headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase();
        if (contentType !== 'application/json') {
            throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported media type', 'Content-Type must be application/json');
        }
    });

    app.addHook('onSend', async (request, reply, payload) => {
        if (request.url.startsWith('/api/v1/')) {
            reply.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
            reply.header('X-Content-Type-Options', 'nosniff');
        }
        return payload;
    });

    app.get('/health', async () => ({ status: 'ok' }));
    app.get('/openapi.yaml', async (_request, reply) =>
        reply.type('application/yaml').send(readFileSync(join(process.cwd(), 'openapi.yaml'), 'utf8')),
    );
    // The version root is the entry point for API discovery. Its links let a
    // client navigate without constructing resource URLs itself (HATEOAS).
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

    registerAuthRoutes(app, authService, tokenVerifier);
    registerClubRoutes(app, db);
    registerFixtureRoutes(app, db);
    registerMatchReportRoutes(app, db, tokenVerifier);

    app.setNotFoundHandler((request, reply) =>
        sendProblem(new ApiError(404, 'ROUTE_NOT_FOUND', 'Route not found', 'The requested route does not exist'), request, reply),
    );

    app.setErrorHandler((error, request, reply) => {
        if (error instanceof ApiError) return sendProblem(error, request, reply);
        if (typeof error === 'object' && error !== null && 'validation' in error && error.validation) {
            return sendProblem(new ApiError(400, 'BAD_REQUEST', 'Invalid request', 'The request does not match the expected schema'), request, reply);
        }
        const clientError = frameworkClientError(error);
        if (clientError) return sendProblem(clientError, request, reply);
        request.log.error(error);
        return sendProblem(new ApiError(500, 'INTERNAL_ERROR', 'Internal server error', 'An unexpected error occurred'), request, reply);
    });

    return app;
}

