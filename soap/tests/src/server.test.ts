import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import path from 'node:path';
import { after, before, test } from 'node:test';

import { seedRows } from '../../database/seed.js';
import { createPurchaseOrderIntakeService } from '../../src/purchaseOrderIntakeService.js';
import type {
    PurchaseOrder,
    PurchaseOrderFields,
    PurchaseOrderRepository,
} from '../../src/purchaseOrder/purchaseOrderTypes.js';
import type {
    PurchaseOrderLine,
    PurchaseOrderLineFields,
    PurchaseOrderLineRepository,
} from '../../src/purchaseOrderLine/purchaseOrderLineTypes.js';
import { readWsdl, start } from '../../src/server.js';

const NS = 'http://guldbergteknik.example/purchase-order/v1';
const SOAP_CONTENT_TYPE = `application/soap+xml; charset=utf-8; action="${NS}/ListPurchaseOrders"`;
const UNSUPPORTED_MEDIA_HINT = 'The call must be POST with Content-Type: application/soap+xml';

class FakePurchaseOrderRepository implements PurchaseOrderRepository {
    private orders: PurchaseOrder[] = [];

    preloadSeed(): void {
        this.orders = seedRows.orders.map((order) => ({ ...order }));
    }

    async findById(id: number): Promise<PurchaseOrder | undefined> {
        return this.orders.find((order) => order.id === id);
    }

    async findAll(): Promise<PurchaseOrder[]> {
        return [...this.orders].sort((left, right) => left.id - right.id);
    }

    async exists(id: number): Promise<boolean> {
        return this.orders.some((order) => order.id === id);
    }

    async buyerOrderNumberTaken(buyerOrderNumber: string, exceptId?: number): Promise<boolean> {
        return this.orders.some((order) => order.buyerOrderNumber === buyerOrderNumber && order.id !== exceptId);
    }

    async insert(fields: PurchaseOrderFields): Promise<PurchaseOrder> {
        const order = { id: this.orders.length + 1, ...fields };
        this.orders.push(order);
        return order;
    }

    async update(id: number, fields: PurchaseOrderFields): Promise<PurchaseOrder> {
        const updated = { id, ...fields };
        const index = this.orders.findIndex((order) => order.id === id);
        this.orders[index] = updated;
        return updated;
    }

    async deleteById(id: number): Promise<void> {
        this.orders = this.orders.filter((order) => order.id !== id);
    }
}

class FakePurchaseOrderLineRepository implements PurchaseOrderLineRepository {
    private lines: PurchaseOrderLine[] = [];

    preloadSeed(): void {
        this.lines = seedRows.lines.map((line) => ({ ...line }));
    }

    async findById(id: number): Promise<PurchaseOrderLine | undefined> {
        return this.lines.find((line) => line.id === id);
    }

    async exists(id: number): Promise<boolean> {
        return this.lines.some((line) => line.id === id);
    }

    async insert(fields: PurchaseOrderLineFields): Promise<PurchaseOrderLine> {
        const line = { id: this.lines.length + 1, ...fields };
        this.lines.push(line);
        return line;
    }

    async update(id: number, fields: PurchaseOrderLineFields): Promise<PurchaseOrderLine> {
        const updated = { id, ...fields };
        const index = this.lines.findIndex((line) => line.id === id);
        this.lines[index] = updated;
        return updated;
    }

    async deleteById(id: number): Promise<void> {
        this.lines = this.lines.filter((line) => line.id !== id);
    }

    async countByPurchaseOrderId(purchaseOrderId: number): Promise<number> {
        return this.lines.filter((line) => line.purchaseOrderId === purchaseOrderId).length;
    }
}

let server: Server;
let port: number;

before(async () => {
    const orders = new FakePurchaseOrderRepository();
    const lines = new FakePurchaseOrderLineRepository();
    orders.preloadSeed();
    lines.preloadSeed();
    server = await start({
        port: 0,
        services: createPurchaseOrderIntakeService({ orders, lines }),
    });
    const address = server.address();
    if (!address || typeof address === 'string') {
        throw new Error('Server did not bind a TCP port');
    }
    port = address.port;
});

after(async () => {
    if (server) {
        await closeServer(server);
    }
});

test('Get WSDL', async () => {
    const response = await fetch(`http://127.0.0.1:${port}/soap?wsdl`);
    const body = await response.text();

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'text/xml');
    for (const text of [
        'PurchaseOrderService',
        'CreatePurchaseOrder',
        'GetPurchaseOrderById',
        'DeletePurchaseOrder',
        'NotFoundFault',
        'ValidationFault',
        'ConflictFault',
    ]) {
        assert.equal(body.includes(text), true);
    }
});

test('GET without wsdl', async () => {
    const response = await fetch(`http://127.0.0.1:${port}/soap`);
    const body = await response.text();

    assert.equal(response.status, 404);
    assert.equal(body.includes('?wsdl'), true);
});

test('GET an unknown path', async () => {
    const response = await fetch(`http://127.0.0.1:${port}/other`);

    assert.equal(response.status, 404);
});

test('Malformed XML', async () => {
    const response = await postSoap('this is not xml');

    assert.equal(response.status, 500);
});

test('Unknown operation', async () => {
    const response = await postSoap(envelope('NotAnOperationRequest'));

    assert.equal(response.status, 500);
});

test('The missing-WSDL helper\'s message includes generate:wsdl', () => {
    assert.throws(
        () => readWsdl(path.join(import.meta.dirname, 'missing-guldbergteknik.wsdl')),
        (error: unknown) => error instanceof Error && error.message.includes('generate:wsdl'),
    );
});

test('A WSDL response does not set Access-Control-Allow-Origin', async () => {
    const response = await fetch(`http://127.0.0.1:${port}/soap?wsdl`);

    assert.equal(response.headers.get('access-control-allow-origin'), null);
});

test('A SOAP response does not set Access-Control-Allow-Origin', async () => {
    const response = await postSoap(envelope('ListPurchaseOrdersRequest'));

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
});

test('A POST /soap that carries Origin is still handled by node-soap', async () => {
    const response = await postSoap(envelope('ListPurchaseOrdersRequest'), {
        Origin: 'http://localhost:3000',
        'Sec-Fetch-Site': 'cross-site',
    });
    const body = await response.text();

    assert.notEqual(response.status, 403);
    assert.equal(response.status, 200);
    assert.equal(body.includes('BROWSER_CALL_REJECTED'), false);
    assert.equal(body.includes('ListPurchaseOrdersResponse'), true);
});

test('Form urlencoded post', async () => {
    const response = await fetch(`http://127.0.0.1:${port}/soap`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
        body: 'buyerOrderNumber=PO-2026-1044',
    });
    const body = await response.text();

    assert.equal(response.status, 415);
    assert.equal(body, UNSUPPORTED_MEDIA_HINT);
    assert.equal(body.includes('Envelope'), false);
});

test('Multipart form post', async () => {
    const response = await fetch(`http://127.0.0.1:${port}/soap`, {
        method: 'POST',
        headers: { 'Content-Type': 'multipart/form-data; boundary=----form' },
        body: '------form\r\nContent-Disposition: form-data; name="buyerOrderNumber"\r\n\r\nPO-2026-1044\r\n------form--\r\n',
    });
    const body = await response.text();

    assert.equal(response.status, 415);
    assert.equal(body, UNSUPPORTED_MEDIA_HINT);
    assert.equal(body.includes('Envelope'), false);
});

async function postSoap(body: string, extraHeaders: Record<string, string> = {}): Promise<Response> {
    return fetch(`http://127.0.0.1:${port}/soap`, {
        method: 'POST',
        headers: {
            'Content-Type': SOAP_CONTENT_TYPE,
            Accept: 'application/soap+xml',
            ...extraHeaders,
        },
        body,
    });
}

function envelope(requestElement: string): string {
    return `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:tns="${NS}">
  <soap:Body>
    <tns:${requestElement}/>
  </soap:Body>
</soap:Envelope>`;
}

function closeServer(httpServer: Server): Promise<void> {
    return new Promise((resolve, reject) => {
        httpServer.close((error) => {
            if (error) {
                reject(error);
                return;
            }

            resolve();
        });
    });
}
