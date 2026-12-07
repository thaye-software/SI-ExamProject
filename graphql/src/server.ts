import 'dotenv/config';

import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

import { createSchema, createYoga, type Plugin } from 'graphql-yoga';

import { connectDatabase } from '../database/connection.js';
import { sessionFromHeader } from './auth.js';
import { type Context, resolvers } from './resolvers.js';

const db = connectDatabase();
const port = Number(process.env.GRAPHQL_PORT ?? 4000);

// CSRF protection - This API is called by backend
// services and tools such as Postman, never by a web page. Browsers add
// `Origin` to cross-origin POSTs and `Sec-Fetch-Site` to every request, and
// page scripts cannot remove either, so a request carrying them was made by a
// web page and is refused before any resolver runs.
const rejectBrowserCalls: Plugin = {
    onRequest({ request, endResponse, fetchAPI }) {
        const header = ['origin', 'sec-fetch-site'].find((name) => request.headers.has(name));
        if (!header) return;
        endResponse(
            fetchAPI.Response.json(
                { errors: [{ message: 'Calls from web pages are not accepted', extensions: { code: 'BROWSER_CALL_REJECTED', header } }] },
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
    // GraphiQL is a web page, which the CSRF rule would block anyway. Use Postman.
    graphiql: false,
    plugins: [rejectBrowserCalls],
    context: async ({ request }) => ({ db, session: await sessionFromHeader(db, request.headers.get('authorization')) }),
});

createServer(yoga).listen(port, () => {
    console.log(`Festival planner GraphQL API on http://localhost:${port}${yoga.graphqlEndpoint}`);
});
