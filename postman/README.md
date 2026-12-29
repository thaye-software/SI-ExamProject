# Postman

This folder holds the exported Postman collection for the REST, GraphQL, SOAP, and SSE APIs, and the script that writes that collection.

The exam asks for a test suite for each of those APIs:

> A test suite in Postman or a similar tool will be provided
>
> It will include positive and negative tests

The delivery also has to include those tests:

> The source code of all 6 APIs, including the tests (collections or similar).

> If the testing tool chosen does not allow to export collections for some type of API (e.g., gRPC in Postman), include screenshots in a pdf document.

> The final project will be structured in folders, one for each API.

SOAP has the same positive and negative requirement, and the SOAP collection is part of that API's delivery:

> A Postman (or equivalent) collection with positive and negative calls.

> One collection exported as JSON under soap/postman/. The exam accepts another tool if it can export the suite. Positive and negative requests are both required.

> The Postman collection starts with this call so a reviewer can see the contract without reading source.

> Each request is a raw XML body, language xml, SOAP 1.2 envelope, tns prefixed elements, and the Content-Type action parameter set to that operation. Tests use pm.test and look at status plus response text.

> Source of this API, including the Postman collection, goes in the soap/ folder of the single group zip.

The working collections stay in the API folders:

- `graphql/postman/`
- `grpc/postman/`
- `rest/postman/`
- `soap/postman/`
- `sse/postman/`
- `websockets/postman/`

This folder does not replace those collections. The gRPC and WebSockets tests are not in the shared file, because the v2.1 export format has no request type for them. Run those from their own folders.

## Files

| File | Contents |
|---|---|
| `SI-ExamProject.postman_collection.json` | One Postman Collection v2.1 file with four folders: REST, GraphQL, SOAP, and SSE. Each folder copies the API's requests and test scripts. |
| `buildCollection.ts` | Reads the REST JSON collection and the other APIs' YAML collections, then writes the shared JSON file. Run it again after a source collection changes. |
| `package.json` | Marks this folder as an ES module and installs the builder dependencies. |

## Collection folders

| Folder | Inner folders |
|---|---|
| REST | `1 Positive`, `2 Negative`, `3 Security`, `4 Logout`, `5 Login demo` |
| GraphQL | `1 Positive`, `2 Negative`, `3 Security`, `4 Logout` |
| SOAP | `1 Positive`, `2 Negative`, `3 Security` |
| SSE | `1 Positive`, `2 Negative`, `3 Security`, `4 Protocol` |

The SOAP folder starts with `Get WSDL`. GraphQL requests keep their GraphQL body. SOAP requests keep the XML body and the Content-Type action parameter.

## Food delivery tests compared

gRPC, WebSockets and SSE share the food delivery business, so their collections test the same cases. Each also has a `4 Protocol` folder for what only that protocol does.

| Case | gRPC | WebSockets | SSE |
|---|---|---|---|
| Place order | `OK` | `placeOrderResult` | 201 |
| Customer and courier chat | Bidirectional stream | Bidirectional socket | POST, then `event: chat` on the stream |
| Empty order, blank item | `INVALID_ARGUMENT` | `INVALID_REQUEST` | 400 |
| Unknown customer | `NOT_FOUND` | `CUSTOMER_NOT_FOUND` | 404 |
| Non-integer customer id | Not possible: `int32` in the `.proto` | `INVALID_REQUEST` | 400 |
| Chat without order, role or participant | `INVALID_ARGUMENT` | `INVALID_REQUEST` | 400 (the order is in the URL) |
| Chat with invalid role, blank message | `INVALID_ARGUMENT` | `INVALID_REQUEST` | 400 |
| Chat on unknown order | `NOT_FOUND` | `ORDER_NOT_FOUND` | 404 |
| Chat as wrong customer, wrong courier | `PERMISSION_DENIED` | `NOT_A_CHAT_PARTICIPANT` | 403 |
| SQL injection, script tag, img onerror | Stored as text or `INVALID_ARGUMENT` | Stored as text or `INVALID_REQUEST` | Stored as text or 400 |
| Call from an unknown website | `PERMISSION_DENIED`, from the `original-origin` a backend passes on | 403 from the `Origin` header, no handshake | 403 from the `Origin` header |

| What differs | gRPC | WebSockets | SSE |
|---|---|---|---|
| Direction | Both ways per call | Both ways, every operation on one socket | Server to client only; writes are separate POSTs |
| After an error | The status ends the stream | An error message; the socket stays open | An HTTP status before the stream starts |
| Ending | Client ends its side, server answers with a status | Close code, such as 1003 for a binary frame | The connection drops |
| Reconnecting | Up to the application | Up to the application | Built in: `retry` and `Last-Event-ID` |
| Tests in Postman | Scripts; streams need Send and End Streaming by hand | No scripts: compare replies with the description | Fully automated |

## Run a folder

Start the server for a folder before running that folder.

| Folder | Server |
|---|---|
| REST | `http://localhost:3000/api/v1` |
| GraphQL | `http://localhost:4000/graphql` |
| SOAP | `http://localhost:8000/soap` |
| SSE | `http://localhost:8090` |

Import `SI-ExamProject.postman_collection.json` in the Postman app. Collection variables already hold the local URLs, authentication tokens, and ids that later requests need.

To run the combined collection from the CLI, without importing it, start the four APIs, then:

```bash
npm install -g postman-cli
postman login
npm run test:postman
```

`postman login` is needed because the collection includes GraphQL requests. A successful run ends with `failed` equal to 0. gRPC and WebSockets are not in this file; run those from their own folders.

## Rebuild the JSON

From this folder:

PowerShell:

```powershell
npm install
npm run build
```

bash:

```bash
npm install
npm run build
```

The script writes `SI-ExamProject.postman_collection.json` in this folder.
