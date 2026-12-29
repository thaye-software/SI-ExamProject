# Community Football League REST API

An amateur football league publishes clubs and fixtures. OAuth2-authenticated referees create match reports after completed fixtures, replace their own draft reports, and delete drafts. A submitted report is immutable.

The API is TypeScript on Node with Fastify, PostgreSQL through Prisma, Keycloak as the OAuth2/OIDC authorization server, and Redis as an independent JWT-revocation store.

## Run it

Only Docker is required:

```bash
cd rest
docker compose up -d --build --wait
```

Services:

| Service | Address |
|---|---|
| REST API | `http://localhost:3000/api/v1` |
| Swagger UI | `http://localhost:3000/documentation/` |
| OpenAPI YAML | `http://localhost:3000/openapi.yaml` |
| Keycloak | `http://localhost:8080` |
| PostgreSQL | `127.0.0.1:5437` |
| Redis | `127.0.0.1:6380` |

Keycloak's local admin is `league.ops` / `Keycloak-Ops-2027`. These credentials are only for the local Docker environment.

Reset all seeded state, including Keycloak and revoked tokens:

```bash
docker compose down -v
docker compose up -d --build --wait
```

## Endpoint summary

All API routes start with `/api/v1`.

| Method | Route | Auth | Purpose |
|---|---|---|---|
| `GET` | `/clubs?q=&page=&size=` | Public | Search clubs by name, city, or home ground |
| `GET` | `/clubs/{id}` | Public | Retrieve one club |
| `GET` | `/fixtures?q=&page=&size=&clubId=&status=` | Public | Search and filter fixtures |
| `GET` | `/fixtures/{id}` | Public | Retrieve one fixture |
| `GET` | `/match-reports?q=&page=&size=&status=` | Bearer | Referee's reports; admins see all |
| `GET` | `/match-reports/{id}` | Bearer | Retrieve one visible report |
| `POST` | `/match-reports` | Bearer | Create a draft for a completed fixture |
| `PUT` | `/match-reports/{id}` | Bearer | Completely replace a draft; may submit it |
| `DELETE` | `/match-reports/{id}` | Bearer | Delete a draft and return collection/fixture links |
| `POST` | `/auth/tokens` | Public | Create an OAuth2 token resource |
| `DELETE` | `/auth/tokens/{tokenId}` | Bearer | Delete the token resource, revoke the refresh token, and blacklist the access JWT |

Collection endpoints return a paged representation with navigation links:

```json
{
  "_links": {
    "self": { "href": "/api/v1/clubs?page=1&size=2" },
    "next": { "href": "/api/v1/clubs?page=2&size=2" },
    "first": { "href": "/api/v1/clubs?page=1&size=2" },
    "last": { "href": "/api/v1/clubs?page=3&size=2" }
  },
  "page": { "number": 1, "size": 2, "totalItems": 5, "totalPages": 3 },
  "_embedded": { "clubs": [] }
}
```

HATEOAS is contextual. A draft report has `update` and `delete` links. A submitted report omits them because those transitions are no longer legal. A completed fixture without a report links to the collection with `createMatchReport`; a fixture with a report links to that report. Creating a token returns `self`, `delete`, and `matchReports` links. Deleting a token or a draft report returns the next public or collection links.

## OAuth2, JWT and logout

The OAuth2 participants are:

- Resource owner: Mette Holm or Jonas Krogh, the referee.
- Client: Postman (client ID `football-league-postman`).
- Authorization server: Keycloak on port 8080.
- Resource server: this REST API on port 3000.

`POST /auth/tokens` proxies Keycloak's OAuth2 password grant and returns the issued tokens plus `tokenId`, the access JWT `jti`. This is convenient for a non-browser Postman collection but is a legacy grant. The exported Keycloak client also enables Authorization Code, and a production browser or mobile client should use Authorization Code with PKCE.

Keycloak signs the JWT with RS256. The resource server retrieves Keycloak's public keys from its JWKS endpoint and verifies signature, issuer, audience, expiry, subject, and JWT ID. The API does not store client state between calls, so resource requests remain stateless.

`DELETE /auth/tokens/{tokenId}` stores `revoked:<jti>` in Redis, not PostgreSQL, and sets its TTL to the JWT's remaining lifetime. The path `tokenId` must match the bearer token's `jti`. Every authenticated request checks Redis after cryptographic validation. Supplying the refresh token on logout also ends the Keycloak session.

Local users:

| User | Password | Roles |
|---|---|---|
| `mette.holm` | `Referee-Mette-2027` | referee |
| `jonas.krogh` | `Admin-Jonas-2027` | referee, league-admin |

## Security

**SQL injection.** Prisma constructs parameterised queries; no input is concatenated into SQL. IDs, scores, pagination, status values, and text lengths are validated before the query. The security collection sends an SQL-injection string as `q` and verifies that it behaves only as search text.

**XSS.** JSON is not rendered as HTML, and stored free text rejects HTML tags and control characters. API responses also include `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'` and `X-Content-Type-Options: nosniff`. Error messages identify fields without reflecting malicious input.

**CSRF.** Authentication is in the `Authorization` header, never a browser cookie, so a forged form cannot carry credentials automatically. A request body must be `application/json`, or the API answers HTTP 415. That makes a browser ask for permission (a CORS preflight) before sending one from another site. On top of that, `refuseOtherWebPages` in [src/server.ts](src/server.ts) checks where a browser call comes from: an `Origin` that is not in `ALLOWED_ORIGINS` gets HTTP 403, and so does a cross-site call without an `Origin`. Only listed origins get CORS headers, so only they can read a response. The default is the API's own address, `http://localhost:3000`, which lets Swagger UI call the API. Add a frontend's address to `ALLOWED_ORIGINS` in `.env`, separated by commas. Postman sends no `Origin` and is not affected. The Postman security folder tests this rule.

Other controls include a 32 KiB request-body limit, login rate limiting, generic credential errors, short-lived JWTs, no-store headers on token/private responses, strict RS256 validation, and RFC-style `application/problem+json` errors.

## Postman

Import both files from [`postman`](postman):

- `Community-Football-League.postman_collection.json`
- `Local.postman_environment.json`

Select **Football League Local** and run folders in order:

1. **Positive** creates a token, exercises collection and item retrieval, creates/replaces/deletes a draft, and leaves the database reusable.
2. **Negative** checks wrong credentials, invalid pagination, unknown IDs, missing auth, ownership, and lifecycle conflicts.
3. **Security** checks SQL injection, stored XSS, and CSRF.
4. **Logout** blacklists the JWT and proves that the same signed token immediately receives 401.
5. **Login_demo** logs in both ways and shows a message naming the method that was used.

### Login_demo

Send a request from the Login_demo folder and open the **Visualize** tab of the response.

- **1_Normal_login** sends the username and password to `POST /auth/tokens`.
- **2_Login_with_OAuth2** uses Authorization Code with PKCE. Open **Authorization**, press **Get New Access Token**, log in on the Keycloak page as `mette.holm` / `Referee-Mette-2027`, press **Use Token**, and send the request. Without a token the API answers 401 and the message stays locked.

The message reads the method from the JWT. Keycloak adds the `auth_time` claim only when the user logs in on its own page. Use the Postman desktop app, because the realm does not allow the web app's callback URL. An automated run skips the OAuth2 test, because that login needs a person.

To run this collection from the CLI, without importing it into the Postman app, install the CLI once, start the API, then:

```bash
npm install -g postman-cli
npm run test:postman
```

A successful run ends with `failed` equal to 0.

## Test data

- Five clubs from København, Aarhus, Odense, and Aalborg.
- Five fixtures: three completed and two scheduled.
- Mette Holm owns draft report 1 for fixture 1.
- Jonas Krogh owns submitted report 2 for fixture 2.
- Completed fixture 5 has no report and is used by the create/replace/delete tests.

## Code layout

| Path | Responsibility |
|---|---|
| [src/server.ts](src/server.ts) | Start here. Security rules, the list of all routes, startup and shutdown |
| [src/clubs.ts](src/clubs.ts) | `GET /clubs` and `GET /clubs/{id}` |
| [src/fixtures.ts](src/fixtures.ts) | `GET /fixtures` and `GET /fixtures/{id}`, with contextual HATEOAS links |
| [src/matchReports.ts](src/matchReports.ts) | The five match-report endpoints, ownership and the draft/submitted rules |
| [src/tokens.ts](src/tokens.ts) | Login, logout, and `authenticate`, which checks the JWT and the Redis blacklist |
| [src/input.ts](src/input.ts) | Reads and validates what the client sent |
| [src/replies.ts](src/replies.ts) | Problem errors, and pages of a collection with their links |
| `database/` | Prisma schema, migration, seed and PostgreSQL connection |
| `auth/realm-export.json` | Reproducible Keycloak realm, clients, roles and users |
| `openapi.yaml` | Specification-first OpenAPI 3.1 contract |
| `postman/` | Exportable positive and negative request suite |

## Integrations

| Integration | Where | How |
|---|---|---|
| Client → REST API | `openapi.yaml`, `src/server.ts` | HTTP and JSON under the versioned `/api/v1` path |
| Routes → PostgreSQL | `database/`, `src/clubs.ts`, `src/fixtures.ts`, `src/matchReports.ts` | Prisma validates the data model and sends parameterised queries |
| Token create/delete → Keycloak | `src/tokens.ts` | OAuth2 token and end-session endpoints |
| JWT → Keycloak keys | `src/tokens.ts` | JOSE verifies RS256 tokens with Keycloak's JWKS |
| Authentication → Redis | `src/tokens.ts` | Revoked JWT IDs are stored with an expiry-based TTL |
| OpenAPI → Swagger UI | `openapi.yaml`, `src/server.ts` | Fastify serves the static contract and documentation interface |
| Containers | `compose.yaml`, `Dockerfile` | Docker Compose connects the API, PostgreSQL, Redis and Keycloak by service name |

