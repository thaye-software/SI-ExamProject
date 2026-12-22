# Postman

This folder holds the exported Postman collection for the REST, GraphQL, gRPC, and SOAP APIs, and the script that writes that collection.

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

`npm run test:postman` in each of those folders still runs that API's own collection. This folder does not replace those collections.

## Files

| File | Contents |
|---|---|
| `SI-ExamProject.postman_collection.json` | One Postman Collection v2.1 file with four folders: REST, GraphQL, gRPC, and SOAP. Each folder copies the API's requests and test scripts. |
| `buildCollection.ts` | Reads the REST JSON collection and the other APIs' YAML collections, then writes the shared JSON file. Run it again after a source collection changes. |
| `package.json` | Marks this folder as an ES module and installs the builder dependencies. |

## Collection folders

| Folder | Inner folders |
|---|---|
| REST | `1 Positive`, `2 Negative`, `3 Security`, `4 Logout` |
| GraphQL | `1 Positive`, `2 Negative`, `3 Security`, `4 Logout` |
| gRPC | `1 Positive`, `2 Negative`, `3 Security` |
| SOAP | `createThroughWithdraw`, `declaredFaults`, `injectionAndMarkup` |

The SOAP folder starts with `Get WSDL`. GraphQL requests keep their GraphQL body. gRPC requests keep `methodPath` and the message. SOAP requests keep the XML body and the Content-Type action parameter.

## Run a folder

Start the server for a folder before running that folder.

| Folder | Server |
|---|---|
| REST | `http://localhost:3000/api/v1` |
| GraphQL | `http://localhost:4000/graphql` |
| gRPC | `localhost:50051` |
| SOAP | `http://localhost:8000/soap` |

Import `SI-ExamProject.postman_collection.json` in the Postman app. Collection variables already hold the local URLs, authentication tokens, ids that later requests need, and the gRPC security payload variables declared by that API's YAML collection.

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
