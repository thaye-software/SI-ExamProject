import 'dotenv/config';

import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { listen as listenSoap } from 'soap';

import { connectDatabase } from '../database/connection.js';
import { PrismaPurchaseOrderRepository } from './purchaseOrder/prismaPurchaseOrderRepository.js';
import { PrismaPurchaseOrderLineRepository } from './purchaseOrderLine/prismaPurchaseOrderLineRepository.js';
import { createPurchaseOrderIntakeService } from './purchaseOrderIntakeService.js';

const WSDL_PATH = path.join(import.meta.dirname, 'guldbergteknik.wsdl');
const NOT_FOUND_HINT = 'POST /soap or GET /soap?wsdl';
const UNSUPPORTED_MEDIA_HINT = 'The call must be POST with Content-Type: application/soap+xml';

export type PurchaseOrderSoapServices = ReturnType<typeof createPurchaseOrderIntakeService>;

export function readWsdl(filePath = WSDL_PATH): string {
    try {
        return readFileSync(filePath, 'utf8');
    } catch {
        throw new Error('WSDL file is missing. Run npm run generate:wsdl.');
    }
}

export async function start({
    port,
    services,
}: {
    port: number;
    services: PurchaseOrderSoapServices;
}): Promise<Server> {
    const wsdl = readWsdl();
    const soapHttp = createServer();
    await attachSoapServer(soapHttp, services, wsdl);

    const server = createServer((req, res) => {
        handleRequest(req, res, wsdl, soapHttp);
    });

    await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, () => {
            server.off('error', reject);
            resolve();
        });
    });

    return server;
}

async function attachSoapServer(soapHttp: Server, services: PurchaseOrderSoapServices, wsdl: string): Promise<void> {
    await new Promise<void>((resolve, reject) => {
        listenSoap(soapHttp, {
            path: '/soap',
            services,
            xml: wsdl,
            forceSoap12Headers: true,
            suppressStack: true,
            callback: (error: unknown) => {
                if (error) {
                    reject(error);
                    return;
                }

                resolve();
            },
        });
    });
}

function handleRequest(req: IncomingMessage, res: ServerResponse, wsdl: string, soapHttp: Server): void {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');

    if (req.method === 'GET' && url.pathname === '/soap' && url.searchParams.has('wsdl')) {
        res.writeHead(200, { 'Content-Type': 'text/xml' });
        res.end(wsdl);
        return;
    }

    if (req.method === 'POST' && url.pathname === '/soap') {
        if (readMediaType(req.headers['content-type']) === 'application/soap+xml') {
            soapHttp.emit('request', req, res);
            return;
        }

        res.writeHead(415, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(UNSUPPORTED_MEDIA_HINT);
        return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(NOT_FOUND_HINT);
}

function readMediaType(header: string | string[] | undefined): string {
    const value = Array.isArray(header) ? header[0] : header;
    if (!value) {
        return '';
    }

    return value.split(';', 1)[0]?.trim().toLowerCase() ?? '';
}

async function main(): Promise<void> {
    try {
        readWsdl();
    } catch (error) {
        console.error(error instanceof Error ? error.message : error);
        process.exit(1);
    }

    const db = connectDatabase();
    const services = createPurchaseOrderIntakeService({
        orders: new PrismaPurchaseOrderRepository(db),
        lines: new PrismaPurchaseOrderLineRepository(db),
    });
    const port = Number(process.env.SOAP_PORT ?? 8000);
    await start({ port, services });
    console.log(`POST http://localhost:${port}/soap`);
    console.log(`GET http://localhost:${port}/soap?wsdl`);
}

function isExecutedDirectly(): boolean {
    const entry = process.argv[1];
    if (!entry) {
        return false;
    }

    return path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url));
}

if (isExecutedDirectly()) {
    main().catch((error: unknown) => {
        console.error(error);
        process.exitCode = 1;
    });
}
