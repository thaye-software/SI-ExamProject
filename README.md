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

The REST, GraphQL, gRPC, SOAP, and SSE requests are also exported as one Postman collection in [postman/SI-ExamProject.postman_collection.json](postman/SI-ExamProject.postman_collection.json). The WebSockets suite stays in [websockets/postman](websockets/postman), with the exported run in [websockets/postman/screenshots.pdf](websockets/postman/screenshots.pdf). SSE also keeps a live-stream record in [sse/postman/screenshots.pdf](sse/postman/screenshots.pdf).
