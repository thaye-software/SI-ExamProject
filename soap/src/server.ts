// Start here. `answer` replies to every request, and a SOAP call ends in one of the nine operations listed below.
import 'dotenv/config';

import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { promisify } from 'node:util';
import { createGunzip } from 'node:zlib';

import { Server as SoapServer, WSDL } from 'soap';

import { senderFault, type Reply } from './faults.js';
import {
    createPurchaseOrderLine,
    deletePurchaseOrderLine,
    getPurchaseOrderLineById,
    updatePurchaseOrderLine,
} from './purchaseOrderLines.js';
import {
    createPurchaseOrder,
    deletePurchaseOrder,
    getPurchaseOrderById,
    listPurchaseOrders,
    updatePurchaseOrder,
} from './purchaseOrders.js';

const MAX_BODY_BYTES = 20 * 1024 * 1024;

const operations = {
    CreatePurchaseOrder: createPurchaseOrder,
    GetPurchaseOrderById: getPurchaseOrderById,
    ListPurchaseOrders: listPurchaseOrders,
    UpdatePurchaseOrder: updatePurchaseOrder,
    DeletePurchaseOrder: deletePurchaseOrder,
    CreatePurchaseOrderLine: createPurchaseOrderLine,
    GetPurchaseOrderLineById: getPurchaseOrderLineById,
    UpdatePurchaseOrderLine: updatePurchaseOrderLine,
    DeletePurchaseOrderLine: deletePurchaseOrderLine,
};

const port = Number(process.env.SOAP_PORT ?? 8000);

// The WSDL is the contract. Only the address in it depends on where the server runs.
const wsdlText = readFileSync(new URL('guldbergteknik.wsdl', import.meta.url), 'utf8').replace(
    'http://localhost:8000/soap',
    `http://localhost:${port}/soap`,
);
const wsdl = new WSDL(wsdlText, '', { forceSoap12Headers: true });
await promisify(wsdl.onReady.bind(wsdl))();

// node-soap turns the XML into a call to one of the operations, and what that returns or throws into XML.
const soap = new SoapServer(null, '/soap', { PurchaseOrderService: { PurchaseOrderPort: operations } }, wsdl);

const server = createServer(async (request, response) => {
    const { status, contentType, body } = await answer(request);
    response.writeHead(status, {
        'Content-Type': contentType,
        // XSS protection: a browser that opens a reply directly runs no scripts and guesses no other content type.
        'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
        'X-Content-Type-Options': 'nosniff',
    });
    response.end(body);
});

async function answer(request: IncomingMessage): Promise<Reply> {
    const url = URL.parse(request.url ?? '/', 'http://localhost');

    if (url?.pathname === '/soap' && request.method === 'GET' && url.searchParams.has('wsdl')) {
        return { status: 200, contentType: 'text/xml', body: wsdlText };
    }
    if (url?.pathname === '/soap' && request.method === 'POST') {
        return answerSoapCall(request);
    }
    return plainText(404, 'POST /soap or GET /soap?wsdl');
}

async function answerSoapCall(request: IncomingMessage): Promise<Reply> {
    // CSRF protection. A form on another web page cannot send this content type, and a script on another page
    // must first ask permission with a CORS preflight, which this server never grants.
    const mediaType = request.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
    if (mediaType !== 'application/soap+xml') {
        return plainText(415, 'The call must be POST with Content-Type: application/soap+xml');
    }

    let xml: string | undefined;
    try {
        xml = await readBody(request);
    } catch {
        return senderFault(400, 'The request body could not be read');
    }
    if (xml === undefined) {
        return senderFault(413, 'The request body is too large');
    }

    const problem = findProblem(xml);
    if (problem) {
        return senderFault(400, problem);
    }

    const { statusCode, body } = await soap.processRequest(xml);
    return { status: statusCode, contentType: 'application/soap+xml; charset=utf-8', body };
}

// Returns undefined when the body is too large.
async function readBody(request: IncomingMessage): Promise<string | undefined> {
    const source = request.headers['content-encoding'] === 'gzip' ? request.pipe(createGunzip()) : request;
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of source) {
        size += chunk.length;
        if (size <= MAX_BODY_BYTES) {
            chunks.push(chunk);
        }
    }
    return size > MAX_BODY_BYTES ? undefined : Buffer.concat(chunks).toString('utf8');
}

// node-soap would answer these mistakes with a 500 that blames the server, so they are caught first.
function findProblem(xml: string): string | undefined {
    if (xml.trim() === '') {
        return 'The request body is empty';
    }

    const unknownOperation = 'The SOAP Body does not contain an operation from the WSDL';
    try {
        const body = wsdl.xmlToObject(xml)?.Body ?? {};
        const element = Object.keys(body).find((key) => key !== 'attributes');
        const isKnown = Object.keys(operations).some((name) => element === `${name}Request`);
        return isKnown ? undefined : unknownOperation;
    } catch (error) {
        const reason = (error as { Fault?: { faultstring?: string } }).Fault?.faultstring;
        return reason === 'Invalid XML' ? 'The request body is not well-formed XML' : unknownOperation;
    }
}

function plainText(status: number, body: string): Reply {
    return { status, contentType: 'text/plain; charset=utf-8', body };
}

server.listen(port, () => {
    console.log(`POST http://localhost:${port}/soap`);
    console.log(`GET http://localhost:${port}/soap?wsdl`);
});
