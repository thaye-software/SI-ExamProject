import 'dotenv/config';

import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

import { createSchema, createYoga, type Plugin } from 'graphql-yoga';

import { connectDatabase } from '../database/connection.js';
import { sessionFromHeader } from './auth.js';
import { allowedOrigins, rejectedHeader } from './browserCallGuard.js';
import { type Context, resolvers } from './resolvers.js';

const db = connectDatabase();
const port = Number(process.env.GRAPHQL_PORT ?? 4000);
const origins = allowedOrigins(port);

const rejectBrowserCalls: Plugin = {
    onRequest({ request, endResponse, fetchAPI }) {
        const header = rejectedHeader(
            request.headers.get('origin') ?? undefined,
            request.headers.get('sec-fetch-site') ?? undefined,
            origins,
        );
        if (!header) return;
        endResponse(
            fetchAPI.Response.json(
                { errors: [{ message: 'Calls from this web page are not accepted', extensions: { code: 'BROWSER_CALL_REJECTED', header } }] },
                { status: 403 },
            ),
        );
    },
};

const yoga = createYoga<{}, Context>({
    schema: createSchema({
        typeDefs: readFileSync(new URL('./schema.graphql', import.meta.url), 'utf8'),
        resolvers,
    }),
    cors: (request) => {
        const origin = request.headers.get('origin');
        if (!origin || !origins.has(origin)) return false;
        return { origin, methods: ['GET', 'POST'], allowedHeaders: ['Authorization', 'Content-Type'], credentials: false };
    },
    // Use Postman instead of the GraphiQL web page.
    graphiql: false,
    plugins: [rejectBrowserCalls],
    context: async ({ request }) => ({ db, session: await sessionFromHeader(db, request.headers.get('authorization')) }),
});

const server = createServer((request, response) => {
    response.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    response.setHeader('X-Content-Type-Options', 'nosniff');
    void yoga(request, response);
});

server.listen(port, () => {
    console.log(`Festival planner GraphQL API on http://localhost:${port}${yoga.graphqlEndpoint}`);
});
