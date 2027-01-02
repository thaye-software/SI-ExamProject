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

## Start everything

With Docker running, start all six APIs and their databases from this folder:

```bash
docker compose up -d --build --wait
```

The first run builds six images and takes a few minutes. Every API migrates and seeds its own database if it is empty. The ETL warehouse gets its tables too, but stays empty until you run the ETL.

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
docker compose exec grpc-api npm run etl       # run the ETL (fills the warehouse)
docker compose down                            # stop everything; add -v to also delete the data
```

[compose.yaml](compose.yaml) reuses the `compose.yaml` in each API's folder, so ports and settings are still changed there. Each folder can also be started on its own, but not at the same time as the root file, because both use the same container names and ports. Run `docker compose down` in one before starting the other. The two ways of starting keep separate data.

## Postman

Start the APIs first.

**REST, GraphQL, SOAP and SSE:** import [postman/SI-ExamProject.postman_collection.json](postman/SI-ExamProject.postman_collection.json) in the Postman app. It needs no environment.

**gRPC and WebSockets:** these are stored as YAML files (Postman's v3 format), because the JSON export has no request type for them. The Import dialog can't read YAML collections. Use one of these instead, with a separate workspace for each API:

- **Postman desktop app, v12 or later:** in a workspace, choose **Local Files** > **Open Folder** and select `grpc` or `websockets`.
- **Postman CLI:** push the collection to a new workspace. Run this in `grpc`, then in `websockets` with another name:

  ```bash
  npm install -g postman-cli
  postman login
  postman workspace create --visibility personal --name "SI Exam gRPC"
  postman workspace push
  ```

  Never add `--push-strategy force-sync`. It deletes everything in the workspace that isn't in the folder.

Then select the `SI-ExamProject-2026` environment. How to run the requests is in the [gRPC](grpc/README.md#test-it) and [WebSockets](websockets/README.md#postman) READMEs. Recorded runs: [gRPC](grpc/postman/screenshots.pdf), [WebSockets](websockets/postman/screenshots.pdf), [SSE](sse/postman/screenshots.pdf).

## Run the Postman tests from the CLI

Install the Postman CLI once:

```bash
npm install -g postman-cli
```

The CLI runs GraphQL requests only when logged in:

```bash
postman login
```

Start the APIs, then run the combined collection from the [postman](postman) folder. That file covers REST, GraphQL, SOAP, and SSE.

```bash
cd postman
npm run test:postman
```

A successful run ends with `failed` equal to 0. The REST OAuth2 login demo is skipped, because that login needs a person. The two SSE requests that open a stream are skipped too, because a stream stays open. Send them by hand; see [sse/README.md](sse/README.md#how-to-demo-the-feed).

gRPC and WebSockets are not in the combined collection. Run those from their own folders; see [grpc/README.md](grpc/README.md#test-it) and [websockets/README.md](websockets/README.md#postman).
