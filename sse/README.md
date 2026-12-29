# Food delivery SSE API

A customer places an order, the server assigns a courier, the courier records delivery status, and customer and courier chat about the delivery. A watcher opens one SSE stream for that order and receives the snapshot, then later order, status and chat events. This is the same food-delivery story as the gRPC API. The stream is one-way. The POST routes are the write path. TypeScript on Node with the built-in HTTP server. Data is stored in PostgreSQL through Prisma, in this API's own database.

| Route | Kind |
|---|---|
| `POST /orders` | Place an order and assign a courier |
| `POST /orders/{id}/status` | Record `PREPARING`, `PICKED_UP` or `DELIVERED` |
| `POST /orders/{id}/messages` | Store a chat line |
| `GET /orders/{id}/events` | Open the SSE stream |

SSE has no IDL. The HTTP routes and the event-stream format in this README are the contract.

## The stream

`GET /orders/{id}/events` answers `Content-Type: text/event-stream`. The first bytes are `retry: 3000`, then a snapshot loaded from PostgreSQL:

```
id: 14
event: snapshot
data: {"order":{...},"messages":[...]}
```

The snapshot id is the latest `order_event` id for that order, or `0` when the log is empty. After the snapshot the response stays open. Later writes push named `order`, `status` or `chat` events. Every 15 seconds the server writes `: keepalive`.

If the request carries `Last-Event-ID`, the server skips the snapshot, replays every `order_event` for that order whose id is greater than `Last-Event-ID`, then stays open. EventSource sets that header by itself after a drop. Postman and curl can send it by hand.

Add `?closeAfter=N` to have the server end the stream after N seconds, from 1 to 60. The Postman tests use it, because a Postman run waits for each response to end. Without it, the stream stays open.

JSON requests send `Content-Type: application/json`. No cookie is read or set.

## Ports

The ports are set in a `.env` file in this folder. Create it from the example:

```bash
cd sse
cp .env.example .env
```

| Variable | Default | Used for |
|---|---|---|
| `SSE_PORT` | `8090` | The API on `http://localhost:8090` |
| `ALLOWED_ORIGINS` | `http://localhost:8090` | Web pages that may call the API, separated by commas |
| `POSTGRES_PORT` | `5436` | PostgreSQL on `localhost` |

If you change `SSE_PORT`, also change `sseUrl` in [postman/environments/Local.environment.yaml](postman/environments/Local.environment.yaml).

This database is not the gRPC shards on 5440–5443. Port 8080 stays with Keycloak. Port 8081 stays with WebSockets. Other APIs in this repo:

| API | Listen | Postgres |
|---|---|---|
| REST | 3000 | 5437 (Redis 6380, Keycloak 8080) |
| GraphQL | 4000 | 5433 |
| gRPC | 50051 | 5440, 5441, 5442, warehouse 5443 |
| SOAP | 8000 | 5434 |
| WebSockets | 8081 | 5435 |
| SSE | 8090 | 5436 |

## Run it with Docker

```bash
cd sse
npm run up
```

This starts PostgreSQL and the API on `http://localhost:8090`. On every start the API applies pending migrations and seeds the test data below if the database is empty. Stop it with `npm run down`, or `docker compose down -v` to also delete the data.

## Run it locally

With Node 22 or later, and only PostgreSQL in Docker:

```bash
cd sse
copy .env.example .env
npm install
npm run db:up
npm run db:migrate
npm run db:seed
npm run dev
```

On bash, use `cp .env.example .env` instead of `copy`.

`order` is a reserved word, so query it as `"order"`. Database and user are `fooddelivery`; the password is `Delivery-Pg-2027`.

## Postman

The collection is in [postman/collections/Food_Delivery_SSE_API](postman/collections/Food_Delivery_SSE_API), with the `Food Delivery SSE Local` environment in [postman/environments](postman/environments). Open the collection in the Postman app. The stream requests use `closeAfter`, so the whole collection can run without stopping. [postman/screenshots.pdf](postman/screenshots.pdf) records the live demo.

To run this collection from the CLI, without importing it into the Postman app, install the CLI once, start the API, then:

```bash
npm install -g postman-cli
npm run test:postman
```

A successful run ends with `failed` equal to 0.

- **Positive:** `1_Delivery_A_Place_order` saves `orderId` and `courierId`. `1_Delivery_B_Open_event_stream` saves `lastEventId`. Then status, customer chat, courier chat, and Last-Event-ID recovery. The collection can run again without reseeding.
- **Negative:** 16 requests. Status and chat tests use seed order 1 (customer 1, courier 1, `PICKED_UP`).
- **Security:** SQL injection, XSS and CSRF. Attack strings are base64-encoded in the folder script, because Postman's cloud firewall refuses them in plain text.
- **Protocol:** what SSE does differently from gRPC and WebSockets: the stream is one-way, a message posted on another connection is pushed to the open stream, the client can resume without duplicates, and an allowed web page can open the stream.

The [test comparison](../postman/README.md#food-delivery-tests-compared) shows the matching gRPC and WebSockets tests.

### How to demo the feed

1. Open `GET /orders/1/events` and leave it open.
2. `POST /orders/1/messages` with a chat line.
3. The `event: chat` frame arrives on the open stream.
4. Reconnect with `Last-Event-ID` and show the missed rows.

The GET never carries the chat write. EventSource cannot send on the stream.

## Test data

| Id | Seeded as |
|---|---|
| Customers 1–6 | Emma Jensen, Lucas Nielsen, Ida Christensen, Noah Andersen, Clara Sørensen, William Rasmussen |
| Couriers 1–2 | Sofie Hansen, Mads Larsen |
| Order 1 | Customer 1, courier 1, Margherita pizza and Tiramisu, Jagtvej 69, status `PICKED_UP`, with two chat messages. Negative tests use this order |
| Order 2 | Customer 5, courier 2, Pad thai, Nørrebrogade 120, status `PREPARING` |
| Order 3 | Customer 2, courier 1, Falafel wrap and Lemonade, Istedgade 18, status `DELIVERED` |

Each seeded order also has matching `order_event` rows. Positive Place order creates a new order and does not delete it.

## Errors

A failure before the stream starts is an HTTP status and a JSON body. Error messages name the field. They never echo the raw input.

| HTTP | Code | When | gRPC counterpart |
|---|---|---|---|
| 400 | `INVALID_REQUEST` | Missing, blank, wrong type, too long, HTML markup, control characters, invalid JSON, bad Last-Event-ID | `INVALID_ARGUMENT` |
| 403 | `BROWSER_CALL_REJECTED` | The call comes from a web page that is not in `ALLOWED_ORIGINS` | `PERMISSION_DENIED` |
| 403 | `NOT_A_CHAT_PARTICIPANT` | Chat write as a customer or courier who is not on that order | `PERMISSION_DENIED` |
| 403 | `NOT_THE_ASSIGNED_COURIER` | Status write whose courierId is not that order's courier | `PERMISSION_DENIED` |
| 404 | `CUSTOMER_NOT_FOUND` | PlaceOrder customerId does not exist | `NOT_FOUND` |
| 404 | `ORDER_NOT_FOUND` | Status, chat or events for an order id that does not exist | `NOT_FOUND` |
| 404 | `NOT_FOUND` | Unknown path | none |
| 405 | `METHOD_NOT_ALLOWED` | Wrong verb on a known path | none |
| 409 | `INVALID_STATUS_TRANSITION` | Status write that stays, skips, or moves backward | `FAILED_PRECONDITION` |
| 409 | `NO_COURIER_AVAILABLE` | PlaceOrder and the courier table is empty | `FAILED_PRECONDITION` |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | POST without Content-Type application/json | none |
| 500 | `INTERNAL` | Anything unexpected. Logged, not described to the client | `INTERNAL` |

## Security

**SQL injection.** Every query goes through the Prisma client. Request values are query parameters. A delivery address that contains SQL is stored and returned as data. An id must be a positive integer, so `1 OR 1=1` is `INVALID_REQUEST` and never becomes a query. See [src/orders.ts](src/orders.ts) and [src/events.ts](src/events.ts).

**XSS.** Free-text fields reject HTML markup and control characters in [src/input.ts](src/input.ts), the same rule as GraphQL and gRPC. `<script>` is never stored. `Sushi <3` is stored. Event data is JSON text on an HTTP stream. Error messages name the field, never the value. Every response also carries `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'` and `X-Content-Type-Options: nosniff`, so a browser that opens one directly runs no scripts and doesn't guess another content type.

**CSRF.** No cookie and no session, so a browser has no credential to attach. [src/server.ts](src/server.ts) refuses a call from a web page that is not in `ALLOWED_ORIGINS` with HTTP 403 and `BROWSER_CALL_REJECTED`, before any handler runs. POST writes also require `Content-Type: application/json`, which a browser form cannot send. Only listed origins get an `Access-Control-Allow-Origin` header, so EventSource works from those pages and no others. Postman sends no Origin and is not affected.

## Code layout

| Path | Contents |
|---|---|
| [src/server.ts](src/server.ts) | Start here. The route table, the CSRF check and shutdown |
| [src/orders.ts](src/orders.ts) | `POST /orders` and `POST /orders/{id}/status`, each from request to response |
| [src/chat.ts](src/chat.ts) | `POST /orders/{id}/messages` |
| [src/events.ts](src/events.ts) | `GET /orders/{id}/events`, and `publish`, which the writes call to push an event to the open streams |
| [src/input.ts](src/input.ts) | Reads and validates what the client sent |
| [src/http.ts](src/http.ts) | `ApiError`, and writing JSON and error responses |
| [database/](database) | Prisma schema, migration, seed and connection |

## Comparison with gRPC and WebSockets

**gRPC.** PlaceOrder is one unary RPC: protobuf request, protobuf response, status codes, HTTP/2. Show `grpc/src/orders.ts`. SSE PlaceOrder is `POST /orders` with JSON, HTTP 201, then an `order` event on any open feed. gRPC Chat is bidirectional: both sides send on one stream. SSE cannot carry the chat write on the feed. The write is `POST /orders/{id}/messages`. The feed pushes chat events one way. gRPC is the service-to-service choice, with an IDL and four RPC kinds. SSE is the browser feed: HTTP, text, built-in reconnect.

**WebSockets.** WebSockets start with HTTP Upgrade and 101 Switching Protocols, then keep one full-duplex connection. Either side can send. Show the WebSockets PlaceOrder and Chat handlers. SSE stays on HTTP. The client opens GET, the server pushes. The client writes with a separate POST. That is why chat on this API is POST plus a one-way chat event, while WebSockets Chat is join and chatMessage on one full-duplex socket. WebSockets carry text and binary. SSE carries text, usually JSON. WebSockets leave reconnection to the application and keep the socket alive with ping and pong. SSE EventSource reconnects and sends Last-Event-ID. This SSE server writes `: keepalive` comments. WebSockets fit chat and live interaction. SSE fits a one-way feed: notifications, dashboards, progress updates, monitoring.

## EventSource

SSE is part of HTML5. The server uses `text/event-stream`. The browser client uses EventSource. `readyState` is 0 CONNECTING, 1 OPEN, or 2 CLOSED. There is no CLOSING state. `close()` ends the connection and sets CLOSED. `open` fires on success, `error` fires if the connection fails, `message` fires for unnamed events, and `addEventListener('chat', ...)` handles a named event. EventSource reconnects automatically and sends Last-Event-ID. Without HTTP/2, Chrome and Firefox limit SSE to 6 connections per browser and domain.

This API refuses that browser call, the same way the other exam APIs refuse web pages. The snippet is still the EventSource interface the conceptual question asks for. The exam demo uses Postman or curl against the same URL.

```js
const source = new EventSource('http://localhost:8090/orders/1/events');
source.addEventListener('open', () => {});
source.addEventListener('snapshot', (event) => {
    const snapshot = JSON.parse(event.data);
});
source.addEventListener('chat', (event) => {
    const message = JSON.parse(event.data);
});
source.addEventListener('status', (event) => {
    const update = JSON.parse(event.data);
});
source.addEventListener('error', () => {});
// source.readyState: 0 CONNECTING, 1 OPEN, 2 CLOSED
// source.close() sets CLOSED and stops automatic reconnect
```
