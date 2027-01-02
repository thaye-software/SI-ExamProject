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

This starts the three shards, the warehouse and the API on `localhost:50051`. The API container creates the tables in every shard and in the warehouse, and seeds the [test data](#test-data) if the shards are empty. The warehouse tables stay empty until you run the ETL.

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

Database, user and password are all `fooddelivery`. In DBeaver use `jdbc:postgresql://127.0.0.1:5440/fooddelivery` and the user and password in their own fields. `order` is a reserved word, so query it as `"order"`.

## Test it

**Postman:** [open the collection](../README.md#postman), select the `SI-ExamProject-2026` environment, and invoke the folders in order:

- **Positive:** *Delivery_A_Place_order* saves `orderId` and `courierId`. Invoke *Delivery_B_Customer_chat* and *Delivery_C_Courier_chat* (each shows the history), press **Send** in either, and the message appears in both. **End Streaming** runs the tests.
- **Negative:** 8 requests, each expecting a specific status code.
- **Security:** SQL injection, XSS and CSRF.

To run this collection from the CLI, without pushing it to a workspace, start the API, then:

```bash
npm install -g postman-cli
npm run test:postman
```

The CLI needs a paid Postman plan to run gRPC collections; without one, use the Postman app. It runs unary `PlaceOrder` requests. Bidirectional `Chat` streams still need **Send** and **End Streaming** in the Postman app. A successful run of the unary requests ends with `failed` equal to 0.

[postman/screenshots.pdf](postman/screenshots.pdf) has a screenshot of each of the 17 tests, run in the Postman app on 2026-12-30, before customers and couriers got UUIDs. The [test comparison](../postman/README.md#food-delivery-tests-compared) shows the matching WebSockets and SSE tests.

Fields are camelCase (`customerId`, `deliveryAddress`); Postman ignores snake_case.

**grpcurl** (server reflection is on):

```bash
grpcurl -plaintext localhost:50051 list
grpcurl -plaintext -H 'original-origin: http://localhost:5173' -d '{"customerId": "2a078bd9-b20c-4c17-b620-06de56d78aba", "items": ["Salmon nigiri"], "deliveryAddress": "Istedgade 18"}' localhost:50051 fooddelivery.v1.OrderService/PlaceOrder
grpcurl -plaintext -H 'original-origin: http://localhost:5173' -H 'order-id: 1' -H 'role: customer' -H 'participant-id: c220b796-817e-4d84-84bc-f2e2888d5ba1' -d '{"text": "Hi"}' localhost:50051 fooddelivery.v1.ChatService/Chat
```

`Chat` takes the chat to join as metadata (`order-id`, `role` = `customer`/`courier`, `participant-id`), because it belongs to the whole stream. `participant-id` is the customer's or courier's UUID; each request is one message, `{"text": "..."}`.

Every call also needs `original-origin` metadata with an origin from `ALLOWED_ORIGINS` (`http://localhost:5173` unless you change it in `.env`). The Postman requests take it from `websiteOrigin` in the environment. See [Security](#security).

### Test data

| Data | Id | Shard |
|---|---|---|
| Customer 1, Emma Jensen | `c220b796-817e-4d84-84bc-f2e2888d5ba1` | 0 |
| Customer 2, Lucas Nielsen | `2a078bd9-b20c-4c17-b620-06de56d78aba` | 2 |
| Customer 3, Ida Christensen | `bee7e686-faaf-4658-b736-f669c999e2b6` | 0 |
| Customer 4, Noah Andersen | `4c73a86b-318d-4837-b137-30e4f7d30c61` | 2 |
| Customer 5, Clara Sørensen | `254de255-8b1c-4884-beea-54b177207a3f` | 1 |
| Customer 6, William Rasmussen | `8871c4c2-8916-4ec4-80eb-c00235058b3e` | 2 |
| Courier 1, Sofie Hansen | `2ddca362-15f7-4f3c-b700-78ee213fe88a` | Every shard |
| Courier 2, Mads Larsen | `5def1049-f8d1-47f4-8887-4634794b2b4c` | Every shard |
| Orders with chat messages: customer 1, customer 5, customer 2 | 1, 2, 3 | 0, 1, 2 |

"Customer 1" is only a short name in this README and the Postman collection. The API knows customers and couriers by their UUID.

## Integrations

Where data crosses a boundary between two systems:

| # | Integration | Where | How |
|---|---|---|---|
| 1 | Client → API | [proto/fooddelivery/v1/food_delivery.proto](proto/fooddelivery/v1/food_delivery.proto) | The `.proto` file is the contract. Buf and ts-proto generate the TypeScript types and service definitions in `src/generated/` when the image is built |
| 2 | gRPC server | [src/server.ts](src/server.ts) | Registers both services, server reflection and the origin check, and listens on HTTP/2 |
| 3 | RPC → domain | [src/orders.ts](src/orders.ts), [src/chat.ts](src/chat.ts) | One function per RPC: validates the request or metadata, applies the rules, reads and writes the shard, and returns or streams the protobuf response |
| 4 | Streaming between clients | [src/chat.ts](src/chat.ts) | `openChats` holds every open `Chat` stream; a sent message is saved, then written to every stream on the same order |
| 5 | Errors → client | [src/errors.ts](src/errors.ts) | Every error is an `RpcError`: a standard gRPC status code and a message |
| 6 | API → shards | [database/shards.ts](database/shards.ts) | `customerShard(id)` and `orderShard(id)` return the Prisma client of the right shard |
| 7 | Schema → shards | [database/setupShards.ts](database/setupShards.ts) | Runs `prisma migrate deploy` once per shard, so all three get the same tables |
| 8 | ETL extract: shards → ETL | [etl/extract.ts](etl/extract.ts) | Reads all tables of each shard in one `REPEATABLE READ` transaction |
| 9 | ETL transform | [etl/transform.ts](etl/transform.ts) | Maps shard rows to the warehouse model. Orders and chat messages get `<shard>-<id>` keys |
| 10 | ETL load: ETL → warehouse | [etl/load.ts](etl/load.ts), [etl/schema.prisma](etl/schema.prisma) | Upserts by key in one transaction; [etl/run.ts](etl/run.ts) runs the three steps |
| 11 | Containers | [compose.yaml](compose.yaml), [Dockerfile](Dockerfile) | Compose's network connects the API to `shard-0`…`warehouse` by name; the container migrates the shards and the warehouse, seeds the shards, then starts the server |

## Sharding

Three PostgreSQL databases with the same tables. [database/shards.ts](database/shards.ts) picks the shard for every query.

| Data | Shard |
|---|---|
| Customer | `sha256(customer id) mod 3` |
| Order, chat message | The customer's shard, so joins and foreign keys never cross shards |
| Courier | Copied to every shard, since every order needs its courier on the same shard |

A customer's id must exist before the customer is saved, because it decides the shard, so the database can't hand it out. That is why it is a UUID: an application can generate one that is unique across all shards without asking any of them. The API has no signup, so the seed has fixed UUIDs. Couriers have UUIDs too, since a courier needs the same id on every shard, and `participant-id` and `sender_id` can be either a customer or a courier. An id is always made lowercase before it is hashed, because the uppercase text would hash to another shard.

`Chat` only knows the order id, so order ids encode their shard: shard 0 hands out 1, 4, 7…, shard 1 hands out 2, 5, 8…, shard 2 hands out 3, 6, 9…, and an order routes to `(id − 1) mod 3`. The seed sets up these id sequences.

`PlaceOrder` reads the customer from their shard, counts courier orders on all three, and writes to the customer's shard. `Chat` reads and writes on the order's shard.

## ETL

The API container creates the warehouse tables when it starts. `docker compose exec api npm run etl` then runs three steps:

1. **Extract** every table from each shard.
2. **Transform:** customers and couriers keep their UUID, which is unique across the shards, and the three copies of a courier merge into one row. Orders and chat messages are numbered by their shard, and every shard has a chat message 1, so the warehouse keys them as `<shard>-<id>`, e.g. `2-1`, and rewrites the foreign keys the same way.
3. **Load:** upserts by key, so a re-run updates rows and never duplicates them.

It prints the row counts per shard and in the warehouse: they add up, and stay the same on a second run. To check by hand, connect to the warehouse (`docker compose exec warehouse psql -U fooddelivery -d fooddelivery`) and run `SELECT key, order_key FROM chat_message;`. The ETL never deletes, so a row deleted on a shard stays in the warehouse.

## Errors

Every error is a standard gRPC status code and a message. An `INVALID_ARGUMENT` message names every invalid field.

| Code | When |
|---|---|
| `INVALID_ARGUMENT` | A field or metadata value is missing, invalid, too long, or contains HTML or control characters |
| `NOT_FOUND` | Customer or order doesn't exist |
| `PERMISSION_DENIED` | Chat on someone else's order, or `original-origin` is missing or not allowed |
| `FAILED_PRECONDITION` | No couriers exist |
| `INTERNAL` | Anything unexpected (logged, not sent) |

## Security

- **SQL injection:** Prisma sends every value as a query parameter. An order id must be a positive int32 and a customer or courier id a UUID, so `1 OR 1=1` gets `INVALID_ARGUMENT`.
- **XSS:** free-text fields reject HTML markup and control characters ([src/input.ts](src/input.ts)), so `<script>` is never stored; `Sushi <3` is still allowed. Errors never echo input.
- **CSRF:** a browser never calls this API itself, a backend does it on the user's behalf. The contract is that this backend passes on the `Origin` header it got from the browser, as `original-origin` metadata. [src/originCheck.ts](src/originCheck.ts) rejects every call whose `original-origin` is missing or not in `ALLOWED_ORIGINS`, before the RPC runs. Only server reflection is exempt. The API can't verify what the backend passes on, so the backend must check the origin itself too, and in production only trusted backends should be able to connect (mTLS). The API has no cookies or sessions.

## Code layout

| Path | Contents |
|---|---|
| [src/server.ts](src/server.ts) | Start here. Connects each RPC to its function, and handles reflection and shutdown |
| [src/orders.ts](src/orders.ts) | `PlaceOrder`, from request to response |
| [src/chat.ts](src/chat.ts) | `Chat`, from joining to the last message |
| [src/input.ts](src/input.ts) | Validation |
| [src/errors.ts](src/errors.ts) | gRPC errors |
| [src/originCheck.ts](src/originCheck.ts) | Rejects calls that did not start on an allowed website |

`database/` holds the shard schema, migrations, seed and routing; `etl/` holds the ETL and the warehouse schema.
