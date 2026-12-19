# Guldberg Teknik SOAP API

This file explains how to run the Postman tests for the SOAP module.

The collection is `postman/collections/guldbergTeknikPurchaseOrders`.
The environment is `postman/environments/Local.environment.yaml`.
That environment sends requests to `http://localhost:8000/soap`.

The collection has three folders, and they must run in this order:

1. `createThroughWithdraw` walks a purchase order from create to delete.
2. `declaredFaults` checks the error cases. It uses the seed and does not change it.
3. `injectionAndMarkup` writes short-lived rows and deletes them.

Run the whole collection twice. The second run shows that the first run cleaned up after itself.

Every command below is given twice: once for PowerShell, once for bash.

## 1. Start the database and the server

Open a terminal in the `soap` folder.

If `.env` is missing, copy the example first.

PowerShell:

```powershell
Copy-Item .env.example .env
```

bash:

```bash
cp .env.example .env
```

Check whether something is already using port 8000. If a command prints a
row, that port is taken and `npm start` will fail with `EADDRINUSE`.

PowerShell:

```powershell
Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue
docker ps --filter "publish=8000"
```

bash:

```bash
lsof -nP -iTCP:8000 -sTCP:LISTEN || ss -ltnp | grep ':8000' || true
docker ps --filter "publish=8000"
```

If Docker shows a container on port 8000, stop that container. 
For example, if the occupant is the container `microservices-gateway-1` do this:

PowerShell:

```powershell
docker stop microservices-gateway-1
```

bash:

```bash
docker stop microservices-gateway-1
```

If the port is taken by a leftover Node process instead, stop the process
id from the check above. Do not stop `wslrelay` or `com.docker.backend`.
Those are Docker itself, not the program that owns the port.

PowerShell:

```powershell
Stop-Process -Id <processId>
```

bash:

```bash
kill <processId>
```

Then confirm port 8000 is free. The check should print nothing.

PowerShell:

```powershell
Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue
```

bash:

```bash
lsof -nP -iTCP:8000 -sTCP:LISTEN || ss -ltnp | grep ':8000' || true
```

Start Postgres, then start the SOAP server.

PowerShell:

```powershell
npm run db:up
npm start
```

bash:

```bash
npm run db:up
npm start
```

Leave that terminal open. The server prints:

```text
POST http://localhost:8000/soap
GET http://localhost:8000/soap?wsdl
```

In a browser, open [http://localhost:8000/soap?wsdl](http://localhost:8000/soap?wsdl).
You should see the WSDL XML.

If you would rather keep the other program on port 8000, start SOAP on
another port and point Postman at it. If you change the port, also change
`soapUrl` in `postman/environments/Local.environment.yaml`.

The seed must already be in the database: order 1 `PO-SEED-1001`, order 2 `PO-SEED-1002`, and line 1.
If those rows are missing:

PowerShell:

```powershell
npm run db:migrate
npm run db:seed
```

bash:

```bash
npm run db:migrate
npm run db:seed
```

## 2. Run the tests from the command line

You need the Postman CLI on your PATH. Check with:

PowerShell:

```powershell
postman --version
```

bash:

```bash
postman --version
```

Then, from the `soap` folder, in a second terminal:

PowerShell:

```powershell
npm run test:postman
```

bash:

```bash
npm run test:postman
```

Run the same command a second time. Do not reseed between the two runs.

A successful run ends with `failed` equal to 0.

## 3. Run the tests in the Postman app

The collection is stored as YAML files. If the Import dialog does not read that format, push the folder to your Postman workspace, the same way as the gRPC collection.

From the `soap` folder:

PowerShell:

```powershell
npm install -g postman-cli
postman login
postman workspace create --visibility personal --name "SI Exam SOAP"
postman workspace push -m "Add Guldberg Teknik SOAP collection"
```

bash:

```bash
npm install -g postman-cli
postman login
postman workspace create --visibility personal --name "SI Exam SOAP"
postman workspace push -m "Add Guldberg Teknik SOAP collection"
```

If you already have a workspace, list it and connect it instead of creating a new one.

PowerShell:

```powershell
postman workspace list
postman workspace connect-git <workspaceId>
```

bash:

```bash
postman workspace list
postman workspace connect-git <workspaceId>
```

Then in the Postman app:

1. Open the `guldbergTeknikPurchaseOrders` collection.
2. Select the `guldbergTeknikSoapLocal` environment.
3. Run the whole collection.
4. Run it a second time.

Each request shows its checks under Test results. All of them should pass.

Do not use `--push-strategy force-sync`. That option deletes other collections in the workspace.

## If a run fails

- If **Get WSDL** fails, the server is not running, or `soapUrl` points at the wrong port.
- If a later request fails because a row already exists, the previous run did not clean up. Restore the seed, then run the collection again.

PowerShell:

```powershell
npm run db:seed
```

bash:

```bash
npm run db:seed
```

- The CLI may print `Could not read response data` for a nested follow-up call. Trust the Pass/Fail lines and the summary table.
