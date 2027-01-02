# Guldberg Teknik SOAP API

Guldberg Teknik takes purchase orders from one factory ERP over SOAP 1.2. A line reserves a quantity. The header cannot be withdrawn while a line remains.

| Operation | Kind | Faults |
|---|---|---|
| `CreatePurchaseOrder` | Change: create a purchase-order header | `ValidationFault` |
| `GetPurchaseOrderById` | Read: one purchase order | `ValidationFault`, `NotFoundFault` |
| `ListPurchaseOrders` | Read: every purchase order, in id order | none |
| `UpdatePurchaseOrder` | Change: replace a purchase-order header | `ValidationFault`, `NotFoundFault` |
| `DeletePurchaseOrder` | Change: withdraw a purchase order | `ValidationFault`, `NotFoundFault`, `ConflictFault` |
| `CreatePurchaseOrderLine` | Change: reserve a quantity on an existing order | `ValidationFault` |
| `GetPurchaseOrderLineById` | Read: one purchase-order line | `ValidationFault`, `NotFoundFault` |
| `UpdatePurchaseOrderLine` | Change: replace a line, including its parent order | `ValidationFault`, `NotFoundFault` |
| `DeletePurchaseOrderLine` | Change: remove a line | `ValidationFault`, `NotFoundFault` |

TypeScript on Node with [node-soap](https://github.com/vpulim/node-soap). The WSDL is generated from one operations list in [src/wsdl.ts](src/wsdl.ts) by `npm run generate:wsdl`, which uses [xmlbuilder2](https://github.com/oozcitak/xmlbuilder2). The server loads the result, [src/guldbergteknik.wsdl](src/guldbergteknik.wsdl), at startup, and `node-soap` uses it to read and write the XML. To add an operation, add it to the list in [src/wsdl.ts](src/wsdl.ts), regenerate the WSDL, and add its function to the list in [src/server.ts](src/server.ts). Data is stored in PostgreSQL through Prisma. The namespace is `http://guldbergteknik.dk/purchase-order/v1`. The service is `PurchaseOrderService` and the port is `PurchaseOrderPort`.

`node-soap` does not enforce the XSD on input. The service repeats the length and range checks.

## Ports

The ports are set in a `.env` file in this folder. Create it from the example.

PowerShell:

```powershell
cd soap
Copy-Item .env.example .env
```

bash:

```bash
cd soap
cp .env.example .env
```

| Variable | Default | Used for |
|---|---|---|
| `SOAP_PORT` | `8000` | The API on `http://localhost:8000/soap` |
| `POSTGRES_PORT` | `5434` | PostgreSQL on `localhost` (not `5432` or `5433`, so it runs next to the gRPC and GraphQL databases) |

If you change `SOAP_PORT`, also change `soapUrl` in [postman/environments/Local.environment.yaml](postman/environments/Local.environment.yaml) and regenerate the WSDL with `npm run generate:wsdl`. The generated address uses that port.

## Run it with Docker

Only Docker is needed.

PowerShell:

```powershell
cd soap
npm run up
```

bash:

```bash
cd soap
npm run up
```

This starts PostgreSQL and the API. The image command regenerates the WSDL, migrates, seeds with `--if-empty`, and starts the server. Data therefore survives a restart. The POST URL is `http://localhost:8000/soap`. The WSDL URL is `http://localhost:8000/soap?wsdl`.

Stop it with `npm run down`. To also delete the data, so the next start seeds it again:

PowerShell:

```powershell
npm run down
docker compose down -v
```

bash:

```bash
npm run down
docker compose down -v
```

## Run it locally

For development, run the API on your machine with Node 22 or later, and only PostgreSQL in Docker.

PowerShell:

```powershell
cd soap
Copy-Item .env.example .env
npm install
npm run db:up
npm run db:migrate
npm run generate:wsdl
npm run db:seed
npm run dev
```

bash:

```bash
cd soap
cp .env.example .env
npm install
npm run db:up
npm run db:migrate
npm run generate:wsdl
npm run db:seed
npm run dev
```

`npm install` generates the Prisma client. `npm run generate:wsdl` writes [src/guldbergteknik.wsdl](src/guldbergteknik.wsdl). `npm run db:seed` empties both tables, then inserts the seed rows below. `npm run dev` restarts on changes.

Stop the API container first if it is running, because both use `SOAP_PORT`.

PowerShell:

```powershell
docker compose stop api
```

bash:

```bash
docker compose stop api
```

The server prints:

```text
POST http://localhost:8000/soap
GET http://localhost:8000/soap?wsdl
```

Call an operation with `POST /soap` and `Content-Type: application/soap+xml`. A charset parameter and an action parameter still count as that type.

## Faults

A declared fault comes back with HTTP 400, `soap:Sender`, and a detail element named after the fault. The reason is the same for every fault of that type. The `message` in the detail names the exact problem. Neither echoes the request XML.

| Fault | Reason | When |
|---|---|---|
| `ValidationFault` | The request contains an invalid value | A required field is missing or blank, a text field is too long, a quantity is outside 1..9999, an id is not an integer, a buyer order number is already used, or a line names a purchase order that does not exist |
| `NotFoundFault` | The requested resource was not found | Get, update, or delete names an id that does not exist |
| `ConflictFault` | The request conflicts with existing data | Delete of a purchase order that still has lines |

Get and Delete declare `ValidationFault` because a non-integer id is that fault. A missing id stays `NotFoundFault`. A line whose `purchaseOrderId` does not exist is `ValidationFault`.

Any other method or path, including `GET /soap` without `?wsdl`, is HTTP 404 and a one-line hint to `POST /soap` or `GET /soap?wsdl`. `POST /soap` with a media type other than `application/soap+xml` is HTTP 415. Malformed XML and an unknown operation are HTTP 400 with a `soap:Sender` fault that has a reason but no detail, because no operation was reached. `findProblem` in [src/server.ts](src/server.ts) checks this before `node-soap` handles the call.

An unexpected error, such as a lost database connection, is HTTP 500 with a `soap:Receiver` fault and a general reason. The real error is only written to the server log.

## Security

The **Security** folder in the Postman collection tries SQL injection, markup and a call from another website.

**SQL injection.** All database access goes through Prisma's query builder, which sends every value as a query parameter. A buyer order number or article number that contains SQL is stored as plain text. An id field is `xsd:int`, so `node-soap` reads only the number at the start: `1 UNION SELECT * FROM purchase_order` becomes `1`, and Get returns only `PO-2026-1001`.

**XSS.** A real HTML tag in a text field is refused. The XML parser reads `<script>` as an element, so the field is not a string and [src/input.ts](src/input.ts) answers with a `ValidationFault`. A tag written as text, `&lt;script&gt;`, is a string and is saved. `node-soap` escapes `<`, `>`, and `&` again when it writes the response, so the tag is sent as text. The Postman tests cover the real tags. Every response also carries `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'` and `X-Content-Type-Options: nosniff`, so a browser that opens one directly runs no scripts and doesn't guess another content type.

**CSRF.** The API has no cookie and no session. An operation is accepted only as `POST` with `Content-Type: application/soap+xml`, which a browser form cannot send. The server never sends `Access-Control-Allow-Origin` and never adds CORS middleware. `GET /soap?wsdl` only returns the WSDL. See [src/server.ts](src/server.ts).

## Test data

| Id | Entity | Seeded as | Used by |
|---|---|---|---|
| Order 1 | Purchase order | `PO-2026-1001`, site `AAR-01`, note `Dock 3, ask for the duty planner` | List, duplicate buyer order number, delete that still has lines, SQL injection in purchase order id |
| Order 2 | Purchase order | `PO-2026-1002`, site `ODE-02`, no delivery note, no lines | Line creates that need an existing empty order, update line moves to another purchase order |
| Line 1 | Purchase-order line | Order 1, article `6204-2RSH`, quantity `10` | Delete purchase order that still has lines |

Order 1 has a line. Order 2 does not.

## Postman

The collection is in [postman/collections/Guldberg_Teknik_Purchase_Orders](postman/collections/Guldberg_Teknik_Purchase_Orders), in Postman's v3 format, with the `guldbergTeknikSoapLocal` environment in [postman/environments/Local.environment.yaml](postman/environments/Local.environment.yaml). That environment sends requests to `http://localhost:8000/soap`. To use the collection in the app, [import the shared collection](../README.md#postman).

The collection has three folders, and they must run in this order:

- **Positive** fetches the WSDL, then walks a purchase order from create through withdraw. It creates its own rows and deletes them, so the collection can run again without reseeding.
- **Negative** checks each declared fault once, plus malformed XML, an unknown operation, and GET without `?wsdl`. It uses the seed and does not change it.
- **Security** shows that SQL injection is stored as data, and that real HTML tags and a call from another website are refused. It writes short-lived rows and deletes them.

Run the whole collection twice. The second run shows that the first run cleaned up after itself.

To run this collection from the CLI, without importing it into the Postman app, install the CLI once, start the API, then:

PowerShell:

```powershell
npm install -g postman-cli
npm run test:postman
```

bash:

```bash
npm install -g postman-cli
npm run test:postman
```

A successful run ends with `failed` equal to 0.

## Code layout

| File | Contents |
|---|---|
| [src/server.ts](src/server.ts) | **Start here.** The nine operations, the WSDL, the media-type check, and the faults for malformed XML and unknown operations |
| [src/purchaseOrders.ts](src/purchaseOrders.ts) | The five purchase-order operations, one function each |
| [src/purchaseOrderLines.ts](src/purchaseOrderLines.ts) | The four line operations, one function each |
| [src/input.ts](src/input.ts) | Validation of ids and text |
| [src/faults.ts](src/faults.ts) | SOAP faults |
| [src/wsdl.ts](src/wsdl.ts) | Creates the WSDL: the list of operations and the five parts of the file |
| [src/guldbergteknik.wsdl](src/guldbergteknik.wsdl) | The generated WSDL |
| [database/](database) | Prisma schema, migration, seed and connection |
