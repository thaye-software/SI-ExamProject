import assert from 'node:assert/strict';
import { test } from 'node:test';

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

const OPERATION_NAMES = [
    'CreatePurchaseOrder',
    'GetPurchaseOrderById',
    'ListPurchaseOrders',
    'UpdatePurchaseOrder',
    'DeletePurchaseOrder',
    'CreatePurchaseOrderLine',
    'GetPurchaseOrderLineById',
    'UpdatePurchaseOrderLine',
    'DeletePurchaseOrderLine',
];

test('The nine function names are present on PurchaseOrderPort and absent from any other key', () => {
    const service = createIntakeService();

    assert.deepEqual(Object.keys(service), ['PurchaseOrderService']);
    assert.deepEqual(Object.keys(service.PurchaseOrderService), ['PurchaseOrderPort']);
    assert.deepEqual(Object.keys(service.PurchaseOrderService.PurchaseOrderPort).sort(), [...OPERATION_NAMES].sort());

    for (const name of OPERATION_NAMES) {
        assert.equal(typeof service.PurchaseOrderService.PurchaseOrderPort[name as keyof typeof service.PurchaseOrderService.PurchaseOrderPort], 'function');
        assert.equal(name in service, false);
        assert.equal(name in service.PurchaseOrderService, false);
    }
});

test('Calling ListPurchaseOrders on the fake returns the fake\'s rows', async () => {
    const service = createIntakeService();

    const listed = await service.PurchaseOrderService.PurchaseOrderPort.ListPurchaseOrders({});

    assert.deepEqual(
        listed.purchaseOrder.map((order) => order.buyerOrderNumber),
        seedRows.orders.map((order) => order.buyerOrderNumber),
    );
});

test('Calling ListPurchaseOrders(null) returns that same list', async () => {
    const service = createIntakeService();
    const port = service.PurchaseOrderService.PurchaseOrderPort;

    assert.deepEqual(await port.ListPurchaseOrders(null), await port.ListPurchaseOrders({}));
});

function createIntakeService() {
    const orders = new FakePurchaseOrderRepository();
    const lines = new FakePurchaseOrderLineRepository();
    orders.preloadSeed();
    lines.preloadSeed();
    return createPurchaseOrderIntakeService({ orders, lines });
}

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
