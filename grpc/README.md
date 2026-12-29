# Food delivery gRPC API

A customer places an order, the server assigns a courier, and customer and courier chat about the delivery. TypeScript on Node with `@grpc/grpc-js`, PostgreSQL through Prisma, spread over three shards, plus an ETL into a warehouse database.

| Service | RPC | Type |
|---|---|---|
| `OrderService` | `PlaceOrder` | Unary: places an order and assigns the courier with the fewest orders |
| `ChatService` | `Chat` | Bidirectional stream: joins an order's chat, returns the history, then relays every message to customer and courier |

## Run it

Only Docker is needed:

```bash
cd grpc
docker compose up -d --build
```

This starts the three shards, the warehouse and the API on `localhost:50051`. The API container migrates every shard and seeds the [test data](#test-data) if the shards are empty.

To reset the data to the seeded state, delete the volumes and start again:

```bash
docker compose down -v
docker compose up -d --build
```

Run the [ETL](#etl) with `docker compose exec api npm run etl`.

### Databases

| Database | Address |
|---|---|
| Shard 0, 1, 2 | `127.0.0.1:5440`, `5441`, `5442` |
| Warehouse | `127.0.0.1:5443` |

Database and user are `fooddelivery`; the password is `Delivery-Pg-2027`. In DBeaver use `jdbc:postgresql://127.0.0.1:5440/fooddelivery` and the user and password in their own fields. `order` is a reserved word, so query it as `"order"`.

## Test it

**Postman:** the collection is in [postman/collections](postman/collections), in Postman's v3 format, which the Import dialog can't read. Push it to your own workspace:

```bash
npm install -g postman-cli
postman login
postman workspace create --visibility personal --name "SI Exam gRPC"
postman workspace push -m "Add food delivery gRPC collection"
```

Never add `--push-strategy force-sync`: it deletes everything else in the workspace. Then select the `SI-ExamProject-2026` environment, which the [WebSockets collection](../websockets/README.md#postman) shares, and invoke the folders in order:

- **Positive:** *1_Delivery_A_Place_order* saves `orderId` and `courierId`. Invoke *1_Delivery_B_Customer_chat* and *1_Delivery_C_Courier_chat* (each shows the history), press **Send** in either, and the message appears in both. **End Streaming** runs the tests.
- **Negative:** 8 requests, each expecting a specific status code.
- **Security:** SQL injection, XSS and CSRF. The attack strings are base64-encoded in the folder script, because Postman's firewall blocks them in plain text.
- **Protocol:** what gRPC does differently from WebSockets and SSE. *1_Error_ends_the_stream*: Invoke, then **Send**. *2_Client_ends_the_stream*: Invoke, then **End Streaming** without sending.

To run this collection from the CLI, without pushing it to a workspace, start the API, then:

```bash
npm install -g postman-cli
npm run test:postman
```

The CLI runs unary `PlaceOrder` requests. Bidirectional `Chat` streams still need **Send** and **End Streaming** in the Postman app. A successful run of the unary requests ends with `failed` equal to 0.

The [test comparison](../postman/README.md#food-delivery-tests-compared) shows the matching WebSockets and SSE tests.

Fields are camelCase (`customerId`, `deliveryAddress`); Postman ignores snake_case.

**grpcurl** (server reflection is on):

```bash
grpcurl -plaintext localhost:50051 list
grpcurl -plaintext -H 'original-origin: http://localhost:5173' -d '{"customerId": 2, "items": ["Salmon nigiri"], "deliveryAddress": "Istedgade 18"}' localhost:50051 fooddelivery.v1.OrderService/PlaceOrder
grpcurl -plaintext -H 'original-origin: http://localhost:5173' -H 'order-id: 1' -H 'role: customer' -H 'participant-id: 1' -d '{"text": "Hi"}' localhost:50051 fooddelivery.v1.ChatService/Chat
```

`Chat` takes the chat to join as metadata (`order-id`, `role` = `customer`/`courier`, `participant-id`), because it belongs to the whole stream; each request is one message, `{"text": "..."}`.

Every call also needs `original-origin` metadata with an origin from `ALLOWED_ORIGINS` (`http://localhost:5173` unless you change it in `.env`). The Postman requests take it from `websiteOrigin` in the environment. See [Security](#security).

### Test data

| Data | Shard |
|---|---|
| Customers 1–6 | 1, 3 → shard 0 · 5 → shard 1 · 2, 4, 6 → shard 2 |
| Couriers 1, 2 | Copied to every shard |
| Order 1 (customer 1), order 2 (customer 5), order 3 (customer 2), with chat messages | Shard 0, 1, 2 |

## Integrations

Where data crosses a boundary between two systems:

| # | Integration | Where | How |
|---|---|---|---|
| 1 | Client → API | [proto/fooddelivery/v1/food_delivery.proto](proto/fooddelivery/v1/food_delivery.proto) | The `.proto` file is the contract. Buf and ts-proto generate the TypeScript types and service definitions in `src/generated/` when the image is built |
| 2 | gRPC server | [src/server.ts](src/server.ts) | Registers both services, server reflection and the origin check, and listens on HTTP/2 |
| 3 | RPC → domain | [src/orders.ts](src/orders.ts), [src/chat.ts](src/chat.ts) | One function per RPC: validates the request or metadata, applies the rules, reads and writes the shard, and returns or streams the protobuf response |
| 4 | Streaming between clients | [src/chat.ts](src/chat.ts) | `openChats` holds every open `Chat` stream; a sent message is saved, then written to every stream on the same order |
| 5 | Errors → client | [src/errors.ts](src/errors.ts) | Every error is an `RpcError`: a gRPC status code with a `google.rpc.Status` in the `grpc-status-details-bin` trailer |
| 6 | API → shards | [database/shards.ts](database/shards.ts) | `customerShard(id)` and `orderShard(id)` return the Prisma client of the right shard |
| 7 | Schema → shards | [database/setupShards.ts](database/setupShards.ts) | Runs `prisma migrate deploy` once per shard, so all three get the same tables |
| 8 | ETL extract: shards → ETL | [etl/extract.ts](etl/extract.ts) | Reads all tables of each shard in one `REPEATABLE READ` transaction |
| 9 | ETL transform | [etl/transform.ts](etl/transform.ts) | Maps shard rows to the warehouse model with `<shard>-<id>` keys |
| 10 | ETL load: ETL → warehouse | [etl/load.ts](etl/load.ts), [etl/schema.prisma](etl/schema.prisma) | Upserts by key in one transaction; [etl/run.ts](etl/run.ts) runs the three steps |
| 11 | Containers | [compose.yaml](compose.yaml), [Dockerfile](Dockerfile) | Compose's network connects the API to `shard-0`…`warehouse` by name; the container migrates, seeds, then starts the server |

## Sharding

Three PostgreSQL databases with the same tables. [database/shards.ts](database/shards.ts) picks the shard for every query.

| Data | Shard |
|---|---|
| Customer | `sha256(customer id) mod 3` |
| Order, chat message | The customer's shard, so joins and foreign keys never cross shards |
| Courier | Copied to every shard, since every order needs its courier on the same shard |

`Chat` only knows the order id, so order ids encode their shard: shard 0 hands out 1, 4, 7…, shard 1 hands out 2, 5, 8…, shard 2 hands out 3, 6, 9…, and an order routes to `(id − 1) mod 3`. The seed sets up these id sequences.

`PlaceOrder` reads the customer from their shard, counts courier orders on all three, and writes to the customer's shard. `Chat` reads and writes on the order's shard.

## ETL

`docker compose exec api npm run etl` migrates the warehouse, then:

1. **Extract** every table from each shard.
2. **Transform:** ids repeat across shards (each has a chat message 1), so the warehouse keys rows as `<shard>-<id>`, e.g. `2-1`, and rewrites foreign keys the same way. Couriers keep their id and the three copies merge into one row.
3. **Load:** upserts by key, so a re-run updates rows and never duplicates them.

It prints the row counts per shard and in the warehouse: they add up, and stay the same on a second run. To check by hand, connect to the warehouse (`docker compose exec warehouse psql -U fooddelivery -d fooddelivery`) and run `SELECT key, order_key FROM chat_message;`. The ETL never deletes, so a row deleted on a shard stays in the warehouse.

## Errors

Standard gRPC status codes, each with a `google.rpc.Status` in the `grpc-status-details-bin` trailer ([richer error model](https://grpc.io/docs/guides/error/#richer-error-model)).

| Code | When | Details |
|---|---|---|
| `INVALID_ARGUMENT` | A field or metadata value is missing, invalid, too long, or contains HTML or control characters | `BadRequest`, `ErrorInfo` |
| `NOT_FOUND` | Customer or order doesn't exist | `ResourceInfo`, `ErrorInfo` |
| `PERMISSION_DENIED` | Chat on someone else's order, or `original-origin` is missing or not allowed | `ErrorInfo` |
| `FAILED_PRECONDITION` | No couriers exist | `PreconditionFailure`, `ErrorInfo` |
| `INTERNAL` | Anything unexpected (logged, not sent) | none |

## Security

- **SQL injection:** Prisma sends every value as a query parameter. Ids must be positive int32 values, so `1 OR 1=1` and `3000000000` get `INVALID_ARGUMENT`.
- **XSS:** free-text fields reject HTML markup and control characters ([src/input.ts](src/input.ts)), so `<script>` is never stored; `Sushi <3` is still allowed. Errors never echo input.
- **CSRF:** a browser never calls this API itself, a backend does it on the user's behalf. The contract is that this backend passes on the `Origin` header it got from the browser, as `original-origin` metadata. [src/originCheck.ts](src/originCheck.ts) rejects every call whose `original-origin` is missing or not in `ALLOWED_ORIGINS`, before the RPC runs. Only server reflection is exempt. The API can't verify what the backend passes on, so the backend must check the origin itself too, and in production only trusted backends should be able to connect (mTLS). The API has no cookies or sessions.

## Code layout

| Path | Contents |
|---|---|
| [src/server.ts](src/server.ts) | Start here. Connects each RPC to its function, and handles reflection and shutdown |
| [src/orders.ts](src/orders.ts) | `PlaceOrder`, from request to response |
| [src/chat.ts](src/chat.ts) | `Chat`, from joining to the last message |
| [src/input.ts](src/input.ts) | Validation |
| [src/errors.ts](src/errors.ts) | gRPC errors with their details |
| [src/originCheck.ts](src/originCheck.ts) | Rejects calls that did not start on an allowed website |

`database/` holds the shard schema, migrations, seed and routing; `etl/` holds the ETL and the warehouse schema.
