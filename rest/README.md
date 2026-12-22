# Community Football League REST API

An amateur football league publishes clubs and fixtures. OAuth2-authenticated referees create match reports after completed fixtures, replace their own draft reports, and delete drafts. A submitted report is immutable.

The API is TypeScript on Node with Fastify, PostgreSQL through Prisma, Keycloak as the OAuth2/OIDC authorization server, and Redis as an independent JWT-revocation store.

## Assignment coverage

| Requirement | Implementation |
|---|---|
| 3 collection GETs with search and pagination | `GET /clubs`, `/fixtures`, `/match-reports`; all accept `q`, `page`, and `size` |
| 3 item GETs | `GET /clubs/{id}`, `/fixtures/{id}`, `/match-reports/{id}` |
| POST, PUT, DELETE | Create, fully replace, and delete match reports |
| Login and logout | `POST /auth/login` and `/auth/logout` |
| REST constraints | Client/server separation, stateless bearer requests, explicit cache headers, layered deployment, self-descriptive JSON/problem messages, uniform interface, HATEOAS |
| Naming | Plural noun resources, IDs in path segments, search/filter/pagination in query parameters, hyphens in `match-reports` |
| Versioning | URI versioning under `/api/v1` |
| OAuth2 with JWT | Keycloak issues RS256 JWT access tokens with the `football-league-api` audience |
| Independent revocation store | Logout blacklists the JWT `jti` in Redis with a TTL equal to the token's remaining lifetime |
| SQL injection, XSS, CSRF | Parameterised Prisma queries; strict ID/text validation and CSP; no cookies plus browser-origin rejection |
| OpenAPI | Specification-first OpenAPI 3.1 file and local Swagger UI |
| Positive and negative tests | Importable Postman collection with positive, negative, security, and logout folders |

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
| PostgreSQL | `127.0.0.1:5434` |
| Redis | `127.0.0.1:6380` |

Keycloak's local admin is `admin` / `admin`. It is only for the Docker exam environment.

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
| `DELETE` | `/match-reports/{id}` | Bearer | Delete a draft |
| `POST` | `/auth/login` | Public | Obtain OAuth2 access and refresh tokens |
| `POST` | `/auth/logout` | Bearer | Revoke refresh token and blacklist access JWT |

The collection response shape follows the lecture examples:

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

HATEOAS is contextual. A draft report has `update` and `delete` links. A submitted report omits them because those transitions are no longer legal. A completed fixture without a report links to the collection with `createMatchReport`; a fixture with a report links to that report.

## OAuth2, JWT and logout

The four OAuth2 roles from the lecture are concrete here:

- Resource owner: Alice or Bob, the referee.
- Client: Postman (client ID `football-league-postman`).
- Authorization server: Keycloak on port 8080.
- Resource server: this REST API on port 3000.

For the assignment's explicit login endpoint, the API proxies Keycloak's OAuth2 password grant. This is convenient for a non-browser Postman collection but is a legacy grant. The exported Keycloak client also enables Authorization Code, and a production browser or mobile client should use Authorization Code with PKCE.

Keycloak signs the JWT with RS256. The resource server retrieves Keycloak's public keys from its JWKS endpoint and verifies signature, issuer, audience, expiry, subject, and JWT ID. The API does not store client state between calls, so resource requests remain stateless.

Logout uses the blacklist strategy from the lecture. The API stores `revoked:<jti>` in Redis, not PostgreSQL, and sets its TTL to the JWT's remaining lifetime. Every authenticated request checks Redis after cryptographic validation. Supplying the refresh token on logout also ends the Keycloak session.

Local users:

| User | Password | Roles |
|---|---|---|
| `alice` | `football-alice` | referee |
| `bob` | `football-bob` | referee, league-admin |

## Security

**SQL injection.** Prisma constructs parameterised queries; no input is concatenated into SQL. IDs, scores, pagination, status values, and text lengths are validated before the repository call. The security collection sends an SQL-injection string as `q` and verifies that it behaves only as search text.

**XSS.** JSON is not rendered as HTML, and stored free text rejects HTML tags and control characters. API responses also include `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'` and `X-Content-Type-Options: nosniff`. Error messages identify fields without reflecting malicious input.

**CSRF.** Authentication is in the `Authorization` header, never a browser cookie, so a forged form cannot carry credentials automatically. Mutations require `Content-Type: application/json`, and API routes reject requests carrying browser `Origin` or `Sec-Fetch-Site` headers. The Postman security folder tests this rule.

Other controls include a 32 KiB request-body limit, login rate limiting, generic credential errors, short-lived JWTs, no-store headers on token/private responses, strict RS256 validation, and RFC-style `application/problem+json` errors.

## Postman

Import both files from [`postman`](postman):

- `Community-Football-League.postman_collection.json`
- `Local.postman_environment.json`

Select **Football League Local** and run folders in order:

1. **Positive** logs in, tests all six mandatory GET forms, creates/replaces/deletes a draft, and leaves the database reusable.
2. **Negative** checks wrong credentials, invalid pagination, unknown IDs, missing auth, ownership, and lifecycle conflicts.
3. **Security** checks SQL injection, stored XSS, and CSRF.
4. **Logout** blacklists the JWT and proves that the same signed token immediately receives 401.

With the Postman CLI installed, the complete collection can also be run with:

```bash
npm run test:postman
```

## Test data

- Five clubs from København, Aarhus, Odense, and Aalborg.
- Five fixtures: three completed and two scheduled.
- Alice owns draft report 1 for fixture 1.
- Bob owns submitted report 2 for fixture 2.
- Completed fixture 5 has no report and is used by the create/replace/delete tests.

## Code layout

| Path | Responsibility |
|---|---|
| `src/routes/clubRoutes.ts` | Club collection/item queries |
| `src/routes/fixtureRoutes.ts` | Fixture search, filtering, collection/item queries |
| `src/routes/matchReportRoutes.ts` | Ownership, lifecycle rules, CRUD, search and pagination |
| `src/representations.ts` | Resource representations and contextual HATEOAS links |
| `src/auth/` | OAuth2 proxy, JWT/JWKS verification and Redis blacklist |
| `src/shared/` | Validation, problem errors, pagination and HATEOAS helpers |
| `database/` | Prisma schema, migration, seed and PostgreSQL connection |
| `auth/realm-export.json` | Reproducible Keycloak realm, clients, roles and users |
| `openapi.yaml` | Specification-first OpenAPI 3.1 contract |
| `postman/` | Exportable positive and negative request suite |
| `tests/` | Fast unit tests for input validation, HATEOAS and revocation |

The integration boundaries to point out at the exam are: client to HTTP routes, route to Prisma/PostgreSQL, resource server to Keycloak/JWKS, logout/auth middleware to Redis, OpenAPI to Swagger UI, and Docker Compose networking between the four services.

