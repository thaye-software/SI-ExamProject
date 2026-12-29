# Food delivery WebSockets API

A customer places an order, the server assigns a courier, and customer and courier chat about the delivery. This is the same PlaceOrder and Chat business as the gRPC API, carried as JSON text frames on one WebSocket connection. TypeScript on Node with the `ws` library. Data is stored in PostgreSQL through Prisma, in this API's own database.

| Operation | JSON types | Kind |
|---|---|---|
| PlaceOrder | `placeOrder` → `placeOrderResult` or `error` | Unary-style: one request message, one reply, matched by `requestId` |
| Chat | `joinChat` → `chatHistory`, then `chatMessage` in both directions | Bidirectional: join, history, then messages for the life of the socket |

WebSockets have no IDL. The JSON contract in this README is the contract.

## Handshake

The client opens `GET /ws` with `Upgrade: websocket`. The server answers `HTTP/1.1 101 Switching Protocols`. After that, either side can send a JSON text frame at any time. No cookie is read or set.

Every 15 seconds the server sends an RFC 6455 ping on each open socket. The `ws` library answers a client ping with a pong. Application chat lines stay JSON text frames. A binary frame is refused with `INVALID_REQUEST` and close code 1003. The protocol itself can carry images and video as binary; this API's contract is JSON.

`ws://` on port 8081 is this API. The lecture default ports are 80 for `ws://` and 443 for `wss://`.

## Ports

The ports are set in a `.env` file in this folder. Create it from the example:

```bash
cd websockets
cp .env.example .env
```

| Variable | Default | Used for |
|---|---|---|
| `WEBSOCKETS_PORT` | `8081` | The API on `ws://localhost:8081/ws` |
| `ALLOWED_ORIGINS` | `http://localhost:8081` | Web pages that may call the API, separated by commas |
| `POSTGRES_PORT` | `5435` | PostgreSQL on `localhost` |

If you change `WEBSOCKETS_PORT`, also change `websocketsUrl` and `websocketsHttpUrl` in [postman/environments/Local.environment.yaml](postman/environments/Local.environment.yaml) and in the [gRPC copy](../grpc/postman/environments/Local.environment.yaml) of that file.

This database is not the gRPC shards on 5440–5443. Port 8080 stays with Keycloak. Port 8090 stays with SSE. Other APIs in this repo:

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
cd websockets
npm run up
```

This starts PostgreSQL and the API on `ws://localhost:8081/ws`. On every start the API applies pending migrations and seeds the test data below if the database is empty. Stop it with `npm run down`, or `docker compose down -v` to also delete the data.

## Run it locally

With Node 22 or later, and only PostgreSQL in Docker:

```bash
cd websockets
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

The collection is in [postman/collections/Food_Delivery_WebSockets_API](postman/collections/Food_Delivery_WebSockets_API), with the `SI-ExamProject-2026` environment in [postman/environments](postman/environments). gRPC uses the same environment, so keep both copies of the file identical: a push from either folder overwrites it in Postman. Open the collection in the Postman app and select the environment.

Postman runs no scripts on WebSocket requests, so they have no automated tests. For each request: **Connect**, send the saved messages in numbered order, and compare the replies with the expected result in the request's description. The three HTTP requests do have tests.

To run those three HTTP tests from the CLI, without importing the collection into the Postman app, install the CLI once, start the API, then:

```bash
npm install -g postman-cli
npm run test:postman
```

A successful run ends with `failed` equal to 0. The WebSocket requests still have to be checked in the Postman app.

- **Positive:** `1_Place_order`, then `2_Customer_chat` and `3_Courier_chat` on seed order 3. To chat about the order you just placed, enter its `id` and `courierId` in the collection variables `orderId` and `courierId`.
- **Negative:** 14 requests. Chat tests use seed order 1 (customer 1, courier 1).
- **Security:** SQL injection, XSS and CSRF. Send *1_Attack_strings_A_Prepare_attack_strings* first: it decodes the attack strings, which are base64-encoded because Postman's cloud firewall refuses them in plain text.
- **Protocol:** what WebSockets do differently from gRPC and SSE: orders and chat on one socket, a socket that survives an error, one join per socket, and a binary frame that closes the socket with code 1003.

[postman/screenshots.pdf](postman/screenshots.pdf) is a recorded run from 2026-12-25. It does not include *6_Join_without_fields* or the *Protocol* folder, and its *2_Place_order_with_blank_item* message has since changed. The [test comparison](../postman/README.md#food-delivery-tests-compared) shows the matching gRPC and SSE tests.

### How to demo Chat

1. Connect **2_Customer_chat** and **3_Courier_chat** in two tabs, and send `1 joinChat` in each.
2. Send `2 chatMessage` from one. The `chatMessage` frame appears on both sockets.

## Test data

| Id | Seeded as |
|---|---|
| Customers 1–6 | Emma Jensen, Lucas Nielsen, Ida Christensen, Noah Andersen, Clara Sørensen, William Rasmussen |
| Couriers 1–2 | Sofie Hansen, Mads Larsen |
| Order 1 | Customer 1, courier 1, Margherita pizza and Tiramisu, Jagtvej 69, with two chat messages. Negative chat tests use this order |
| Order 2 | Customer 5, courier 2, Pad thai, Nørrebrogade 120 |
| Order 3 | Customer 2, courier 1, Falafel wrap and Lemonade, Istedgade 18 |

Positive Place order creates a new order and does not delete it.

## Errors

Every failure after the handshake is a JSON text frame. The socket stays open unless the failure is a refused handshake or a binary frame. Error messages name the field. They never echo the raw input.

| Code | When | gRPC counterpart |
|---|---|---|
| `INVALID_REQUEST` | Missing, blank, wrong type, too long, HTML markup, control characters, unknown type, invalid JSON, chatMessage before join | `INVALID_ARGUMENT` |
| `CUSTOMER_NOT_FOUND` | PlaceOrder customerId does not exist | `NOT_FOUND` |
| `ORDER_NOT_FOUND` | joinChat orderId does not exist | `NOT_FOUND` |
| `NOT_A_CHAT_PARTICIPANT` | Join as a customer or courier who is not on that order | `PERMISSION_DENIED` |
| `NO_COURIER_AVAILABLE` | PlaceOrder and the courier table is empty | `FAILED_PRECONDITION` |
| `INTERNAL` | Anything unexpected. Logged, not described to the client | `INTERNAL` |
| `BROWSER_CALL_REJECTED` | Handshake came from a web page that is not in `ALLOWED_ORIGINS` (HTTP 403) | CSRF refusal |

`GET /ws` without Upgrade is HTTP 426. Any other path is HTTP 404. Both reply `Connect with WebSocket to /ws.`

## Security

**SQL injection.** Every query goes through the Prisma client. Request values are query parameters. A delivery address that contains SQL is stored and returned as data. An id must be a positive integer, so `1 OR 1=1` is `INVALID_REQUEST` and never becomes a query. See [src/orders.ts](src/orders.ts) and [src/chat.ts](src/chat.ts).

**XSS.** Free-text fields reject HTML markup and control characters in [src/input.ts](src/input.ts), the same rule as GraphQL and gRPC. `<script>` is never stored. `Sushi <3` is stored. Error messages name the field, never the value.

**CSRF.** No cookie and no session, so a browser has no credential to attach. `headerFromOtherWebPage` in [src/server.ts](src/server.ts) refuses a handshake from a web page that is not in `ALLOWED_ORIGINS` with HTTP 403 and `BROWSER_CALL_REJECTED`, before 101 Switching Protocols. CORS does not apply to WebSockets: a browser lets any page open a socket to any server, so the server has to check the Origin itself. Postman sends no Origin and is not affected.

## Code layout

| Path | Contents |
|---|---|
| [src/server.ts](src/server.ts) | Start here. The handshake, the CSRF check, the life of one client, and shutdown |
| [src/orders.ts](src/orders.ts) | `placeOrder`, from message to reply |
| [src/chat.ts](src/chat.ts) | `joinChat` and `chatMessage`, and who is in which chat right now |
| [src/input.ts](src/input.ts) | Reads and validates what the client sent |
| [src/replies.ts](src/replies.ts) | `ApiError`, and sending JSON and error replies |
| [database/](database) | Prisma schema, migration, seed and connection |

## Comparison with gRPC

**Unary PlaceOrder.** gRPC has `food_delivery.proto`, a generated stub, one request message, one response message, protobuf and status codes. Show `grpc/src/orders.ts`. WebSockets send one JSON `placeOrder` frame and one `placeOrderResult` or `error` frame, with `requestId` to match them, and the same business rules. Show [src/orders.ts](src/orders.ts). gRPC has an IDL and a typed unary RPC. WebSockets invent the JSON shape. gRPC is the better service-to-service call. WebSockets keep one connection open.

**Bidirectional Chat.** gRPC Chat is a stream with metadata `order-id` / `role` / `participant-id`, history then messages, all in one function that lasts as long as the stream. Show `grpc/src/chat.ts`. WebSockets send `joinChat`, receive `chatHistory`, then `chatMessage` in both directions on the same socket, with the same rules. Every message is its own function call, so the server remembers in `openChats` who joined on which socket. Show [src/chat.ts](src/chat.ts). A WebSocket is already full duplex, so one connection carries join, history and later messages. gRPC adds a schema, status codes, HTTP/2 multiplexing and easier load balancing. WebSockets have no IDL, keep a stateful TCP socket per client, and leave reconnection to the application.

## Polling, long polling, and WebSockets

Show the handshake in [src/server.ts](src/server.ts), then:

| | Constant polling | Long polling | WebSockets |
|---|---|---|---|
| Transport | Repeated HTTP requests | Held HTTP request, then a new one | Persistent full-duplex TCP |
| Direction | Client asks, server answers | Client asks, server answers when ready | Either side can send anytime |
| Lifetime | Short request/response | Open until data or timeout | Open until closed |
| Latency | Medium to high | Lower than constant polling | Very low |
| Fallback | Ordinary HTTP | Ordinary HTTP | May be blocked by proxies |

Constant polling: the client repeatedly sends a new HTTP request. Each transmission can open a new TCP connection, which starts with a 3-way handshake. Most replies say nothing has changed.

Long polling: an architectural pattern, not a protocol. The client opens an HTTP request and leaves it open until the server has something to send, or until a timeout. Then the connection ends and the client opens a new one. Long polling remains the fallback when WebSockets cannot be used.

WebSockets: HTTP Upgrade, 101 Switching Protocols, then one full-duplex TCP connection. Either side can send at any time.

## Browser WebSocket API

The lecture client is a page. This API refuses that browser call, the same way the other exam APIs refuse web pages. The snippet is still the interface the conceptual question asks for. The exam demo uses Postman against the same URL. Ping and pong stay on the protocol layer; the browser API does not expose them as chat messages.

`readyState` is 0 CONNECTING, 1 OPEN, 2 CLOSING, 3 CLOSED. Events are `onopen`, `onmessage`, `onerror` and `onclose`.

```js
const socket = new WebSocket('ws://localhost:8081/ws');
socket.addEventListener('open', () => {
    socket.send(JSON.stringify({
        type: 'joinChat',
        orderId: 1,
        role: 'customer',
        participantId: 1
    }));
});
socket.addEventListener('message', (event) => {
    const payload = JSON.parse(event.data);
});
socket.addEventListener('close', () => {});
socket.addEventListener('error', () => {});
```
