# SI-ExamProject
Monorepo for the SystemIntegration Exam Project containing 6 different "APIs"; REST, GraphQL, SOAP, gRPC, WebSockets, ServerSentEvents, also an example for database sharding and ETL (Extract, Transform, Load)

| Folder | API | Scenario |
|---|---|---|
| [rest](rest) | REST | Community football league: browse clubs and fixtures, write referee match reports |
| [graphql](graphql) | GraphQL | Festival planner: browse festivals and artists, build a personal schedule |
| [grpc](grpc) | gRPC | Food delivery: place orders and chat with the courier |
| [soap](soap) | SOAP | Guldberg Teknik: a factory ERP submits spare-part purchase orders |
| [websockets](websockets) | WebSockets | Food delivery: the same PlaceOrder and Chat operations as gRPC, on one WebSocket |
| [sse](sse) | Server-Sent Events | Food delivery: watch one order as a one-way event stream |

The gRPC folder also holds the three PostgreSQL shards and the ETL process that loads them into a warehouse database.

REST login and logout are token resources: `POST /api/v1/auth/tokens` and `DELETE /api/v1/auth/tokens/{tokenId}`. Token create, token delete, and match-report DELETE return contextual `_links`.

The REST, GraphQL, SOAP, and SSE requests are also exported as one Postman collection in [postman/SI-ExamProject.postman_collection.json](postman/SI-ExamProject.postman_collection.json). The gRPC suite stays in [grpc/postman](grpc/postman), because that export format has no gRPC requests. The WebSockets suite stays in [websockets/postman](websockets/postman), with a recorded run in [websockets/postman/screenshots.pdf](websockets/postman/screenshots.pdf). SSE also keeps a live-stream record in [sse/postman/screenshots.pdf](sse/postman/screenshots.pdf).

## Start everything

With Docker running, start all six APIs and their databases from this folder:

```bash
docker compose up -d --build --wait
```

The first run builds six images and takes a few minutes. Every API migrates and seeds its own database if it is empty.

| API | Address | Service |
|---|---|---|
| REST | `http://localhost:3000` (Keycloak on `8080`) | `rest-api` |
| GraphQL | `http://localhost:4000/graphql` | `graphql-api` |
| SOAP | `http://localhost:8000/soap?wsdl` | `soap-api` |
| gRPC | `localhost:50051` | `grpc-api` |
| WebSockets | `ws://localhost:8081/ws` | `websockets-api` |
| SSE | `http://localhost:8090` | `sse-api` |

```bash
docker compose up -d --build --wait rest-api   # one API and its databases
docker compose logs -f soap-api                # follow one API's log
docker compose exec grpc-api npm run etl       # run the ETL
docker compose down                            # stop everything; add -v to also delete the data
```

[compose.yaml](compose.yaml) reuses the `compose.yaml` in each API's folder, so ports and settings are still changed there. Each folder can also be started on its own, but not at the same time as the root file, because both use the same container names and ports. Run `docker compose down` in one before starting the other. The two ways of starting keep separate data.

## Run the Postman tests from the CLI

Install the Postman CLI once:

```bash
npm install -g postman-cli
```

The CLI runs GraphQL requests only when logged in:

```bash
postman login
```

Start the APIs, then run the combined collection from the [postman](postman) folder. That file covers REST, GraphQL, SOAP, and SSE. No import into the Postman app is needed.

```bash
cd postman
npm run test:postman
```

A successful run ends with `failed` equal to 0. The REST OAuth2 login demo is skipped, because that login needs a person.

gRPC and WebSockets are not in the combined collection. Run those from their own folders; see [grpc/README.md](grpc/README.md#test-it) and [websockets/README.md](websockets/README.md#postman).
