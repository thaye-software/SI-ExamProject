# Food delivery gRPC API

A customer places a food order, the server assigns a courier, and customer and courier chat about the delivery.

| Service | RPC | Type |
|---|---|---|
| `OrderService` | `PlaceOrder` | Unary: places an order and assigns the courier with the fewest orders |
| `ChatService` | `Chat` | Bidirectional streaming: opening the stream joins an order's chat, the server answers with the history, and then every message from customer and courier is relayed to both |

TypeScript on Node with `@grpc/grpc-js`. TypeScript code is generated from the `.proto` files with Buf and ts-proto, and data is stored in PostgreSQL through Prisma, spread over three shards. An ETL process copies all three shards into a separate warehouse database ([Sharding](#sharding), [ETL](#etl)).

## Ports

[Docker](#run-it-with-docker) needs no settings. The API listens on `localhost:50051`, and the databases have fixed ports on `localhost`: the three shards on `5440`, `5441` and `5442`, and the warehouse the ETL loads into on `5443`.

Settings go in a `.env` file in this folder, which you create from the example:

```bash
cd grpc
cp .env.example .env
```

| Variable | Default | Used for |
|---|---|---|
| `GRPC_PORT` | `50051` | The gRPC API on `localhost`, in Docker and locally. Change it if the port is already taken on your machine |
| `SHARD_0_URL`, `SHARD_1_URL`, `SHARD_2_URL` | `127.0.0.1:5440`, `5441`, `5442` | The three shards, only when you [run it locally](#run-it-locally) |
| `WAREHOUSE_URL` | `127.0.0.1:5443` | The warehouse, only when you run the ETL locally |

With Docker the file is optional: compose reads `GRPC_PORT` from it, and the API container gets its database URLs from [compose.yaml](compose.yaml), because inside Docker it reaches the databases by container name (`shard-0:5432`) and not through `127.0.0.1`. Running locally needs the file, or it stops with an error naming the missing URL.

If you change `GRPC_PORT`, also change `grpcUrl` in [postman/environments/Local.environment.yaml](postman/environments/Local.environment.yaml), so the Postman tests reach the API.

## Run it with Docker

Only Docker is needed:

```bash
cd grpc
docker compose up -d --build
```

This starts the three shards, the warehouse and the API, which listens on `localhost:50051` (or your `GRPC_PORT`). On every start the API container applies pending migrations to every shard and seeds the test data below if the shards are empty, so data survives restarts. Stop it with `docker compose down`, or `docker compose down -v` to also delete the data, so the next start seeds it again.

The image generates its own code while it's built: `npm ci` runs `buf generate` (protobuf code into `src/generated/`) and `prisma generate` (the shard client into `database/generated/`, the warehouse client into `etl/generated/`). After changing a `.proto` file or the Prisma schema, keep the `--build` flag so the image is rebuilt; without it, compose reuses the old image.

## Run it locally

For development, run the API on your machine with Node 22 or later, and only the databases in Docker:

```bash
cd grpc
npm install            # also generates the protobuf code and the Prisma clients
npm run db:up          # starts the three shards and the warehouse in Docker
npm run db:setup       # migrates every shard
npm run db:seed        # empties every shard, sets up its order ids, then inserts the test data below
npm run dev            # restarts on changes
```

`npm run db:migrate` creates a new migration against shard 0 only. Run `npm run db:setup` afterwards to apply it to all three.

Stop the API container first (`docker compose stop api`) if it's running, because both use `GRPC_PORT`.

`npm run generate` regenerates the protobuf code and the Prisma client. Neither is committed. `npm run lint:proto` checks the `.proto` files against Buf's standard rules.

The contract is [proto/fooddelivery/v1/food_delivery.proto](proto/fooddelivery/v1/food_delivery.proto). Server reflection is on, so Postman and grpcurl can list the services without the file.

### Joining a chat

Opening a chat and sending a message are two different operations, like opening a chat window and typing in it. Opening the `Chat` stream joins the chat, and every request on the stream is one message, `{"text": "..."}`. Which chat to join is sent as call metadata (gRPC's request headers), because it belongs to the whole stream, not to a single message:

| Metadata key | Value |
|---|---|
| `order-id` | The order to chat about |
| `role` | `customer` or `courier` |
| `participant-id` | The customer's or courier's id |

The server checks the metadata as soon as the stream opens, so a wrong order or participant fails before any message is sent. In a production system, the participant would come from the caller's auth token instead of being sent by the client.

## Errors

Every error uses a standard gRPC status code and carries a `google.rpc.Status` in the `grpc-status-details-bin` trailer (Google's [richer error model](https://grpc.io/docs/guides/error/#richer-error-model)). The detail types in [proto/google/rpc](proto/google/rpc) are copied from googleapis.

| Code | When | Details |
|---|---|---|
| `INVALID_ARGUMENT` (3) | A field or chat metadata value is missing, invalid or too long, or contains HTML markup or control characters | `BadRequest` with one field violation per problem, plus `ErrorInfo` |
| `NOT_FOUND` (5) | The customer or order doesn't exist | `ResourceInfo`, plus `ErrorInfo` |
| `PERMISSION_DENIED` (7) | Someone opens the chat of an order that isn't theirs, or a web page calls the API | `ErrorInfo` |
| `FAILED_PRECONDITION` (9) | An order is placed while no couriers exist | `PreconditionFailure`, plus `ErrorInfo` |
| `INTERNAL` (13) | Anything unexpected; the cause is logged on the server, not sent to the client | none |

## Security

The API is protected against SQL injection, XSS and CSRF. The **3 Security** folder in the Postman collection tries each attack. Its attack strings are base64-encoded in the folder's script and decoded into variables when a request runs, because Postman's cloud firewall (Cloudflare) refuses a push that contains them in plain text, with a 403.

**SQL injection.** All database access goes through Prisma's query builder, which sends every value as a query parameter, never as part of the SQL text. A value like `'; DROP TABLE "order"; --` is stored as plain text. The only hand-written SQL is in the seed script. It uses Prisma's tagged-template `$executeRaw`, which also parameterises values, and it takes no input. The one exception is `ALTER SEQUENCE`, which PostgreSQL doesn't let you parameterise; its values are numbers from the script itself. Ids are typed `int32` fields, and the chat's ids in metadata must be positive integers that fit in an `int32`, so `1 OR 1=1` and `3000000000` are rejected with `INVALID_ARGUMENT`.

**XSS.** The API returns protobuf over HTTP/2 with the content type `application/grpc`, which a browser never renders as HTML. The risk is stored XSS: an order item, address or chat message that a frontend later shows as HTML. So every free-text field rejects HTML markup (`<script>`, `<img ...>`, `</b>`, `<!--`) and control characters with `INVALID_ARGUMENT` ([src/shared/validation.ts](src/shared/validation.ts)). Plain text such as `Sushi <3` is still allowed. Error messages name the field, never the value that was sent, so input isn't reflected back. A frontend should still render this data as text (`textContent`, or React's default escaping), not as HTML.

**CSRF.** In a CSRF attack, a web page makes the victim's browser send a request that the browser authenticates automatically with cookies. This API has no cookies or sessions to ride on, and a browser can't make a native gRPC call: an HTML form can only post `application/x-www-form-urlencoded`, `multipart/form-data` or `text/plain` over HTTP/1.1, which the server refuses. A `fetch()` with the `application/grpc` content type needs a CORS preflight, which the server never approves. On top of that, an interceptor ([src/shared/browserCallGuard.ts](src/shared/browserCallGuard.ts)) refuses every call that carries the `Origin` or `Sec-Fetch-Site` header, which browsers add and page scripts can't remove, with `PERMISSION_DENIED`. If a browser frontend is added later through gRPC-Web, that check becomes an allowlist of trusted origins.

## Sharding

The API stores its data in three PostgreSQL databases (shards) with the same tables. [database/shards.ts](database/shards.ts) holds the routing, and the repositories ask it which shard to use for each query.

| Data | Shard | Why |
|---|---|---|
| Customer | `sha256(customer id) mod 3` | The hash spreads customers evenly, even when ids are sequential |
| Order, chat message | The customer's shard | A customer's orders and chats are on one shard, so foreign keys and joins never cross shards |
| Courier | Copied to every shard | A courier delivers for customers on every shard, and every order needs its courier on the same shard |

`Chat` only gets an order id, not a customer id, so the order id itself has to say where the order is. Each shard hands out order ids in its own lane: shard 0 gives 1, 4, 7…, shard 1 gives 2, 5, 8…, shard 2 gives 3, 6, 9…. Routing an order id is `(id − 1) mod 3`, with no lookup table and no query to every shard. The seed sets this up when it empties a shard, by restarting the shard's order id sequence at its lane, so seed a shard before the API uses it.

| Operation | Shards it uses |
|---|---|
| `PlaceOrder` | Reads the customer from their shard and counts each courier's orders on all three, then writes the order to the customer's shard |
| `Chat` | Reads the order and its messages from the shard its id routes to, and writes new messages there |

## ETL

The ETL copies all three shards into the warehouse database. With the API running in Docker, run it inside the API container:

```bash
docker compose exec api npm run etl
```

When you [run it locally](#run-it-locally), it's `npm run etl`. Both apply the warehouse's migrations first, so the warehouse needs no setup. The code is in [etl/](etl):

| Step | File | What it does |
|---|---|---|
| Extract | [extract.ts](etl/extract.ts) | Reads every table of each shard in one `REPEATABLE READ` transaction, so all reads see the same moment |
| Transform | [transform.ts](etl/transform.ts) | Gives every row a warehouse key and points the foreign keys at those keys |
| Load | [load.ts](etl/load.ts) | Upserts every row by its key in one transaction, couriers and customers before orders, orders before chat messages |

Each shard numbers its rows from 1, so customer, order and chat message ids repeat across shards. The warehouse ([etl/schema.prisma](etl/schema.prisma)) keys them as `<shard>-<id>`. For example, chat message 1 on shard 2 is `2-1`, and the order it belongs to is `2-<order id>`. Couriers are the same on every shard, so they keep their id, and the three copies are upserted into one row.

The key is the same on every run, so the load step updates rows it loaded before instead of adding new ones. Running the ETL again adds no duplicates, and changes on the shards are copied over. The ETL prints the row counts it extracted from each shard and the counts now in the warehouse, so you can check that they add up and stay the same on a second run. The ETL never deletes, so a row deleted on a shard stays in the warehouse.

## Test data

| Id | Seeded as | Shard |
|---|---|---|
| Customers 1–6 | Emma Jensen, Lucas Nielsen, Ida Christensen, Noah Andersen, Clara Sørensen, William Rasmussen | 1 and 3 on shard 0, 5 on shard 1, and 2, 4 and 6 on shard 2 |
| Couriers 1, 2 | Sofie Hansen, Mads Larsen | Every shard |
| Order 1 | Customer 1, courier 1, with two chat messages | 0 |
| Order 2 | Customer 5, courier 2, with one chat message | 1 |
| Order 3 | Customer 2, courier 1, with one chat message | 2 |

## Postman

The collection is in [postman/collections/Food Delivery gRPC API](postman/collections/Food%20Delivery%20gRPC%20API), in Postman's v3 format (one YAML file per request), with the `SI-ExamProject-2026` environment in [postman/environments](postman/environments). Postman's Import dialog doesn't read this format, so get it into the app by pushing it to a workspace, as described below.

- **1 Positive** places an order, then lets the customer and the assigned courier chat about it. It creates a new order every run, so the collection can be run again without reseeding.
- **2 Negative** has 9 requests that each expect a specific gRPC status code. The chat requests fail as soon as you press Invoke, except **Chat with blank message**, which joins and fails when you press Send. It never changes data.
- **3 Security** tries SQL injection, XSS and CSRF; see [Security](#security). Its first request creates an order with SQL in the address.

Message fields are written in camelCase (`customerId`, `deliveryAddress`), the JSON names protobuf generates from the snake_case `.proto` fields. Postman ignores the snake_case spelling, so those fields arrive as 0 or empty.

Select the `SI-ExamProject-2026` environment and invoke the requests in folder order. Each request's test results are under **Test results**.

1. **Place order** creates the order and saves `orderId` and `courierId` for the chat requests.
2. **Customer chat** and **Courier chat** are the two chat windows. Their **Metadata** tab names the chat to join. Press **Invoke** in both: each joins the chat and shows the history right away.
3. Press **Send** to send the message. To send another, change `text` and press **Send** again. Every message appears in both tabs.
4. Press **End Streaming** in both tabs to close the chat and run their tests.

`npm run test:postman` runs the whole collection with the Postman CLI after `postman login`. Running gRPC requests as a collection needs Postman's multi-protocol runner, which isn't part of the Free plan.

### Push the collection to your own Postman workspace

A free Postman account is enough. From the `grpc` folder:

```bash
npm install -g postman-cli
postman login
```

Link the folder to a workspace. Either create a new one:

```bash
postman workspace create --visibility personal --name "SI Exam gRPC"
```

Or use one you already have. Find its id with `postman workspace list`, then:

```bash
postman workspace connect-git <workspaceId>
```

Then push:

```bash
postman workspace push -m "Add food delivery gRPC collection"
```

Open the workspace in the Postman app, select the `SI-ExamProject-2026` environment, and invoke the requests in folder order. Run the push again after pulling collection changes from git; it updates the same collection.

> **Never add `--push-strategy force-sync`.** It makes the workspace match this folder exactly, which deletes every other collection and environment in it.

The link is saved in `.postman/`, which is in `.gitignore` because each teammate links to their own workspace.

## grpcurl

```bash
grpcurl -plaintext localhost:50051 list
grpcurl -plaintext -d '{"customerId": 2, "items": ["Salmon nigiri"], "deliveryAddress": "Istedgade 18"}' localhost:50051 fooddelivery.v1.OrderService/PlaceOrder
grpcurl -plaintext -H 'order-id: 1' -H 'role: customer' -H 'participant-id: 1' -d '{"text": "Hello from grpcurl"}' localhost:50051 fooddelivery.v1.ChatService/Chat
```

## Code layout

Each domain (`order`, `chat`, `customer`, `courier`) has a folder in `src/` with its interfaces in `interface/`, its types, and a Prisma repository. `order` and `chat` also have a service and a controller. `customer` and `courier` only have a repository, because no RPC exposes them directly. Classes depend on interfaces, and [src/server.ts](src/server.ts) is the only file that creates them. `database/` holds the Prisma schema, migration, seed, connection and shard routing. `etl/` holds the ETL process and the warehouse's Prisma schema and migration.
