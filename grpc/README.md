# Food delivery gRPC API

A customer places a food order, the server assigns a courier, and customer and courier chat about the delivery.

| Service | RPC | Type |
|---|---|---|
| `OrderService` | `PlaceOrder` | Unary: places an order and assigns the courier with the fewest orders |
| `ChatService` | `Chat` | Bidirectional streaming: opening the stream joins an order's chat, the server answers with the history, and then every message from customer and courier is relayed to both |

TypeScript on Node with `@grpc/grpc-js`. TypeScript code is generated from the `.proto` files with Buf and ts-proto, and data is stored in PostgreSQL through Prisma.

## Ports

The ports are set in a `.env` file in this folder. Create it from the example:

```bash
cd grpc
cp .env.example .env
```

| Variable | Default | Used for |
|---|---|---|
| `GRPC_PORT` | `50051` | The gRPC API on `localhost` |
| `POSTGRES_PORT` | `5432` | PostgreSQL on `localhost` |

If a port is already taken on your machine, change it in `.env`. Both `docker compose` and `npm run dev` read the same file, and the API finds PostgreSQL on the port you set. Without a `.env` file, the defaults are used.

If you change `GRPC_PORT`, also change `grpcUrl` in [postman/environments/Local.environment.yaml](postman/environments/Local.environment.yaml), so the Postman tests reach the API.

## Run it with Docker

Only Docker is needed:

```bash
cd grpc
docker compose up -d --build
```

This starts PostgreSQL and the API, which listens on `localhost:50051` (or your `GRPC_PORT`). On every start the API container applies pending migrations and seeds the test data below if the database is empty, so data survives restarts. Stop it with `docker compose down`, or `docker compose down -v` to also delete the data, so the next start seeds it again.

The image generates its own code while it's built: `npm ci` runs `buf generate` (protobuf code into `src/generated/`) and `prisma generate` (Prisma client into `database/generated/`). After changing a `.proto` file or the Prisma schema, keep the `--build` flag so the image is rebuilt; without it, compose reuses the old image.

## Run it locally

For development, run the API on your machine with Node 22 or later, and only PostgreSQL in Docker:

```bash
cd grpc
npm install            # also generates the protobuf code and the Prisma client
npm run db:up          # starts only PostgreSQL in Docker
npx prisma migrate deploy
npm run db:seed        # empties every table, then inserts the test data below
npm run dev            # restarts on changes
```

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
| `INVALID_ARGUMENT` (3) | A field or chat metadata value is missing, invalid or too long | `BadRequest` with one field violation per problem, plus `ErrorInfo` |
| `NOT_FOUND` (5) | The customer or order doesn't exist | `ResourceInfo`, plus `ErrorInfo` |
| `PERMISSION_DENIED` (7) | Someone opens the chat of an order that isn't theirs | `ErrorInfo` |
| `FAILED_PRECONDITION` (9) | An order is placed while no couriers exist | `PreconditionFailure`, plus `ErrorInfo` |
| `INTERNAL` (13) | Anything unexpected; the cause is logged on the server, not sent to the client | none |

## Test data

| Id | Seeded as |
|---|---|
| Customers 1, 2 | Emma Jensen, Lucas Nielsen |
| Couriers 1, 2 | Sofie Hansen, Mads Larsen |
| Order 1 | Customer 1, courier 1, with two chat messages |

## Postman

The collection is in [postman/collections/Food Delivery gRPC API](postman/collections/Food%20Delivery%20gRPC%20API), in Postman's v3 format (one YAML file per request), with the `SI-ExamProject-2026` environment in [postman/environments](postman/environments). Postman's Import dialog doesn't read this format, so get it into the app by pushing it to a workspace, as described below.

- **1 Positive** places an order, then lets the customer and the assigned courier chat about it. It creates a new order every run, so the collection can be run again without reseeding.
- **2 Negative** has 9 requests that each expect a specific gRPC status code. The chat requests fail as soon as you press Invoke, except **Chat with blank message**, which joins and fails when you press Send. It never changes data.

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

Each domain (`order`, `chat`, `customer`, `courier`) has a folder in `src/` with its interfaces in `interface/`, its types, and a Prisma repository. `order` and `chat` also have a service and a controller. `customer` and `courier` only have a repository, because no RPC exposes them directly. Classes depend on interfaces, and [src/server.ts](src/server.ts) is the only file that creates them. `database/` holds the Prisma schema, migration, seed and connection.
