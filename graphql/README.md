# Festival planner GraphQL API

Anyone can browse festivals, their stages, artists and performances. A logged-in user builds a personal schedule of performances, and the API refuses a performance that overlaps one already in the schedule.

| Operation | Kind | Auth |
|---|---|---|
| `festivals` | Query: all festivals | Public |
| `festival(id)` | Query: one festival with nested stages, performances and artists | Public |
| `artist(id)` | Query: one artist with every performance, across festivals | Public |
| `mySchedule` | Query: the user's schedule, in start order | Bearer token |
| `login(username, password): String!` | Mutation: returns a bearer token | Public |
| `logout: Boolean!` | Mutation: revokes the token sent with the request | Bearer token |
| `addToMySchedule(performanceId, note)` | Mutation: adds a performance, with an optional note | Bearer token |
| `removeFromMySchedule(performanceId)` | Mutation: removes a performance | Bearer token |

TypeScript on Node with [GraphQL Yoga](https://the-guild.dev/graphql/yoga-server). The API is schema-first: the SDL schema is [src/schema.graphql](src/schema.graphql), which the server loads at startup, and the resolvers are in [src/resolvers.ts](src/resolvers.ts). Data is stored in PostgreSQL through Prisma.

## Ports

The ports are set in a `.env` file in this folder. Create it from the example:

```bash
cd graphql
cp .env.example .env
```

| Variable | Default | Used for |
|---|---|---|
| `GRAPHQL_PORT` | `4000` | The API on `http://localhost:4000/graphql` |
| `ALLOWED_ORIGINS` | `http://localhost:4000` | Web pages that may call the API, separated by commas |
| `POSTGRES_PORT` | `5433` | PostgreSQL on `localhost` (not `5432`, so it runs next to the gRPC API's database) |

If you change `GRAPHQL_PORT`, also change `graphqlUrl` in [postman/environments/Local.environment.yaml](postman/environments/Local.environment.yaml).

## Run it with Docker

```bash
cd graphql
docker compose up -d --build
```

This starts PostgreSQL and the API. On every start the API applies pending migrations and seeds the test data below if the database is empty. Stop it with `docker compose down`, or `docker compose down -v` to also delete the data.

## Run it locally

With Node 22 or later, and only PostgreSQL in Docker:

```bash
cd graphql
npm install            # also generates the Prisma client
npm run db:up          # starts only PostgreSQL in Docker
npx prisma migrate deploy
npm run db:seed        # empties every table, then inserts the test data below
npm run dev            # restarts on changes
```

GraphiQL is turned off. Use Postman or curl:

```bash
curl -s localhost:4000/graphql -H 'content-type: application/json' \
  -d '{"query":"mutation { login(username: \"sofie.berg\", password: \"Festival-Sofie-2027\") }"}'
curl -s localhost:4000/graphql -H 'content-type: application/json' -H 'authorization: Bearer <token>' \
  -d '{"query":"{ mySchedule { note performance { id startsAt artist { name } } } }"}'
```

## Authentication

`login` checks the password against a salted scrypt hash, then creates a random 256-bit token and returns it once. The database stores only the token's **SHA-256 hash** in the `session` table, with an expiry one hour ahead, so someone who reads the table can't use it to log in. Every request sends `Authorization: Bearer <token>`; the server hashes it and looks the hash up. `logout` deletes that row, so the token stops working at once. A wrong username and a wrong password give the same error and take the same time, so the API doesn't reveal which users exist. See [src/auth.ts](src/auth.ts).

## Errors

GraphQL errors come back with HTTP 200 and a code in `errors[0].extensions.code`:

| Code | When |
|---|---|
| `BAD_USER_INPUT` | An id isn't a positive integer, or a text field is blank, too long, or contains HTML markup or control characters. `extensions.field` names the field |
| `UNAUTHENTICATED` | Wrong username or password, or a missing, unknown, expired or revoked bearer token |
| `NOT_FOUND` | The festival, artist or performance doesn't exist, or the performance isn't in the schedule |
| `SCHEDULE_CONFLICT` | The performance overlaps one already in the schedule (including itself). `extensions.conflictingPerformanceId` names it |
| `GRAPHQL_VALIDATION_FAILED` | The query asks for something that isn't in the schema |
| `BROWSER_CALL_REJECTED` | The request came from a web page that is not in `ALLOWED_ORIGINS` (HTTP 403) |

Unexpected errors are masked as `Unexpected error.`; the cause is logged on the server, not sent to the client.

## Security

The **3 Security** folder in the Postman collection tries each attack. Like the gRPC collection, its attack strings are base64-encoded in the folder's script, because Postman's cloud firewall refuses to save them in plain text.

**SQL injection.** All database access goes through Prisma's query builder, which sends every value as a query parameter. A username like `sofie.berg' OR '1'='1' --` is compared as plain text and matches no user. Ids must be positive integers, so `1 OR 1=1` is rejected with `BAD_USER_INPUT` before it reaches the database.

**XSS.** Responses are JSON, which a browser doesn't render as HTML. The risk is stored XSS: a schedule note that a frontend later shows as HTML. So every free-text input (`username`, `note`) rejects HTML markup and control characters ([src/validation.ts](src/validation.ts), the same rule as the gRPC API). Error messages name the field, never the value. Every response also carries `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'` and `X-Content-Type-Options: nosniff`, so a browser that opens one directly runs no scripts and doesn't guess another content type.

**CSRF.** The token travels in the `Authorization` header, which a browser never adds by itself, so there are no cookies for a forged request to ride on. On top of that, a Yoga plugin in [src/server.ts](src/server.ts) uses [src/browserCallGuard.ts](src/browserCallGuard.ts) to check the `Origin` and `Sec-Fetch-Site` headers, which browsers add and page scripts can't change. A web page that is not in `ALLOWED_ORIGINS` gets HTTP 403, and only listed origins get CORS headers. Yoga also refuses mutations sent with GET.

## Test data

| Id | Seeded as |
|---|---|
| Festivals 1, 2 | Harbour Sound (København, 24-27 June 2027), Forest Beats (Aarhus, 12-14 August 2027) |
| Stages 1, 2, 3 | Dock Stage and Warehouse Tent at festival 1, Clearing at festival 2 |
| Artists 1-4 | The Low Tides, Neon Fjord, Kasper Moss, Birch & Ash |
| Performances 1-6 | 1 and 2 overlap on 24 June; 5 and 6 are at Forest Beats |
| Users | `sofie.berg` / `Festival-Sofie-2027` (performance 1 in the schedule), `lars.holm` / `Festival-Lars-2027` |

## Postman

The collection is in [postman/collections/Festival Planner GraphQL API](postman/collections/Festival%20Planner%20GraphQL%20API), in Postman's v3 format, with the `Festival Planner Local` environment in [postman/environments](postman/environments). Get it into the app by pushing it to a workspace, the same way as the gRPC collection (see [grpc/README.md](../grpc/README.md#test-it)).

The collection sends the token saved by **Login as sofie.berg** as a bearer token on every request that doesn't set its own auth.

- **1 Positive** (7 requests) logs in, browses festivals and artists, adds performance 4 to the schedule, reads it and removes it again, so the collection can be rerun without reseeding.
- **2 Negative** (12 requests) wrong credentials, missing and invalid tokens, unknown and malformed ids, a field that isn't in the schema, and overlapping performances. It never changes data.
- **3 Security** (5 requests) SQL injection, XSS and CSRF; see [Security](#security).
- **4 Logout** (3 requests) logs out, then checks that the revoked token is refused.

To run this collection from the CLI, without pushing it to a workspace, install the CLI once, start the API, then:

```bash
npm install -g postman-cli
postman login           # the Postman CLI only runs GraphQL requests when logged in
npm run test:postman
```

A successful run ends with `failed` equal to 0.

## Code layout

| File | Contents |
|---|---|
| [src/schema.graphql](src/schema.graphql) | The SDL schema |
| [src/resolvers.ts](src/resolvers.ts) | Query, mutation and field resolvers |
| [src/auth.ts](src/auth.ts) | Password hashing, token hashing, sessions |
| [src/validation.ts](src/validation.ts) | Id and text validation |
| [src/browserCallGuard.ts](src/browserCallGuard.ts) | Allowed origins and the CSRF check |
| [src/server.ts](src/server.ts) | Yoga server, CSRF plugin, request context |
| [database/](database) | Prisma schema, migration, seed and connection |
