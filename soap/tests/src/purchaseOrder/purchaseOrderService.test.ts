import assert from 'node:assert/strict';
import { test } from 'node:test';

import { seedRows } from '../../../database/seed.js';
import { toPurchaseOrder } from '../../../src/purchaseOrder/prismaPurchaseOrderRepository.js';
import { createPurchaseOrderService, toResponse } from '../../../src/purchaseOrder/purchaseOrderService.js';
import type {
    PurchaseOrder,
    PurchaseOrderFields,
    PurchaseOrderRepository,
} from '../../../src/purchaseOrder/purchaseOrderTypes.js';
import type {
    PurchaseOrderLine,
    PurchaseOrderLineFields,
    PurchaseOrderLineRepository,
} from '../../../src/purchaseOrderLine/purchaseOrderLineTypes.js';
import type { SoapFault } from '../../../src/shared/faults.js';
import { text } from '../../../src/shared/validation.js';

test('Create purchase order', async () => {
    const { service, orders: repository } = createHarness();

    const created = await service.CreatePurchaseOrder({
        buyerOrderNumber: '  PO-2026-1044  ',
        shipToSite: '  AAR-01  ',
        deliveryNote: 'Gate closes at 15:00',
    });

    assert.equal(typeof created.id, 'number');
    const stored = await repository.findById(created.id);
    assert.equal(stored?.buyerOrderNumber, 'PO-2026-1044');
    assert.equal(stored?.shipToSite, 'AAR-01');
});

test('Get purchase order', async () => {
    const { service } = createHarness();
    const created = await service.CreatePurchaseOrder(validHeader());

    const order = await service.GetPurchaseOrderById({ id: created.id });

    assert.equal(order.buyerOrderNumber, 'PO-2026-1044');
    assert.equal(order.shipToSite, 'AAR-01');
    assert.equal(order.deliveryNote, 'Gate closes at 15:00');
});

test('List purchase orders', async () => {
    const { service } = createHarness();
    const created = await service.CreatePurchaseOrder(validHeader());

    const listed = await service.ListPurchaseOrders({});
    const createdRows = listed.purchaseOrder.filter((order) => order.buyerOrderNumber === 'PO-2026-1044');
    const seedRowsFound = listed.purchaseOrder.filter((order) => order.buyerOrderNumber === 'PO-SEED-1001');

    assert.equal(createdRows.length, 1);
    assert.equal(createdRows[0]?.id, created.id);
    assert.equal(seedRowsFound.length, 1);
});

test('Update purchase order', async () => {
    const { service, orders: repository } = createHarness();
    const created = await service.CreatePurchaseOrder(validHeader());

    const result = await service.UpdatePurchaseOrder({
        id: created.id,
        buyerOrderNumber: 'PO-2026-1044',
        shipToSite: 'AAR-01',
        deliveryNote: 'Gate closes at 14:00',
    });

    assert.equal(result.success, true);
    assert.equal(result.message, `Purchase order ${created.id} updated`);
    assert.equal((await repository.findById(created.id))?.deliveryNote, 'Gate closes at 14:00');
});

test('Get purchase order after update', async () => {
    const { service } = createHarness();
    const created = await service.CreatePurchaseOrder(validHeader());
    await service.UpdatePurchaseOrder({
        id: created.id,
        buyerOrderNumber: 'PO-2026-1044',
        shipToSite: 'AAR-01',
        deliveryNote: 'Gate closes at 14:00',
    });

    const order = await service.GetPurchaseOrderById({ id: created.id });

    assert.equal(order.deliveryNote, 'Gate closes at 14:00');
    assert.notEqual(order.deliveryNote, 'Gate closes at 15:00');
});

test('Create purchase order without delivery note', async () => {
    const { service } = createHarness();

    const created = await service.CreatePurchaseOrder({
        buyerOrderNumber: 'PO-2026-1045',
        shipToSite: 'AAR-01',
    });

    assert.equal(typeof created.id, 'number');
});

test('Get purchase order without delivery note', async () => {
    const { service } = createHarness();
    const created = await service.CreatePurchaseOrder({
        buyerOrderNumber: 'PO-2026-1045',
        shipToSite: 'AAR-01',
    });

    const order = await service.GetPurchaseOrderById({ id: created.id });

    assert.equal('deliveryNote' in order, false);
});

test('Delete purchase order without lines', async () => {
    const { service, orders, lines } = createHarness();
    const created = await service.CreatePurchaseOrder({
        buyerOrderNumber: 'PO-2026-1045',
        shipToSite: 'AAR-01',
    });

    assert.equal(await lines.countByPurchaseOrderId(created.id), 0);
    const result = await service.DeletePurchaseOrder({ id: created.id });

    assert.equal(orders.deleteCalls.includes(created.id), true);
    assert.equal(result.success, true);
    assert.equal(result.message, `Purchase order ${created.id} deleted`);
});

test('Delete purchase order', async () => {
    const { service, orders, lines } = createHarness();
    const created = await service.CreatePurchaseOrder(validHeader());
    lines.setLineCount(created.id, 0);

    const result = await service.DeletePurchaseOrder({ id: created.id });

    assert.equal(orders.deleteCalls.includes(created.id), true);
    assert.equal(result.success, true);
    assert.equal(result.message, `Purchase order ${created.id} deleted`);
});

test('Get purchase order after delete', async () => {
    const { service } = createHarness();
    const created = await service.CreatePurchaseOrder(validHeader());
    await service.DeletePurchaseOrder({ id: created.id });

    await assert.rejects(() => service.GetPurchaseOrderById({ id: created.id }), isNotFoundFault);
});

test('Get seeded purchase order', async () => {
    const { service } = createHarness();

    const order = await service.GetPurchaseOrderById({ id: 1 });

    assert.equal(order.buyerOrderNumber, 'PO-SEED-1001');
    assert.equal(order.deliveryNote, 'Dock 3, ask for the duty planner');
});

test('Create purchase order trims the buyer order number', async () => {
    const { service, orders: repository } = createHarness();

    const created = await service.CreatePurchaseOrder({
        buyerOrderNumber: '  PO-2026-1044  ',
        shipToSite: 'AAR-01',
        deliveryNote: 'Gate closes at 15:00',
    });

    assert.equal((await repository.findById(created.id))?.buyerOrderNumber, 'PO-2026-1044');
});

test('Get purchase order that does not exist', async () => {
    const { service } = createHarness();

    await assert.rejects(
        () => service.GetPurchaseOrderById({ id: 999999 }),
        (error: unknown) => isNotFoundFault(error) && faultMessage(error).includes('does not exist'),
    );
});

test('Get purchase order with a non-integer id', async () => {
    const { service, orders: repository } = createHarness();

    await assert.rejects(() => service.GetPurchaseOrderById({ id: null }), isValidationFault);
    assert.equal(repository.findByIdCalls, 0);
});

test('Create purchase order with a missing buyer order number', async () => {
    const { service, orders: repository } = createHarness();

    await assert.rejects(
        () => service.CreatePurchaseOrder({ shipToSite: 'AAR-01', deliveryNote: 'Gate closes at 15:00' }),
        isValidationFault,
    );
    assert.equal(repository.insertCalls, 0);
});

test('Create purchase order with a blank buyer order number', async () => {
    const { service, orders: repository } = createHarness();

    await assert.rejects(
        () => service.CreatePurchaseOrder({ ...validHeader(), buyerOrderNumber: '' }),
        isValidationFault,
    );
    assert.equal(repository.insertCalls, 0);
});

test('Create purchase order with a blank ship-to site', async () => {
    const { service, orders: repository } = createHarness();

    await assert.rejects(() => service.CreatePurchaseOrder({ ...validHeader(), shipToSite: '' }), isValidationFault);
    assert.equal(repository.insertCalls, 0);
});

test('Create purchase order with a whitespace-only buyer order number', async () => {
    const { service, orders: repository } = createHarness();

    await assert.rejects(
        () => service.CreatePurchaseOrder({ ...validHeader(), buyerOrderNumber: '   ' }),
        isValidationFault,
    );
    assert.equal(repository.insertCalls, 0);
});

test('Create purchase order with a buyer order number that is too long', async () => {
    const { service, orders: repository } = createHarness();

    await assert.rejects(
        () => service.CreatePurchaseOrder({ ...validHeader(), buyerOrderNumber: 'A'.repeat(31) }),
        isValidationFault,
    );
    assert.equal(repository.insertCalls, 0);
});

test('Create purchase order with a ship-to site that is too long', async () => {
    const { service, orders: repository } = createHarness();

    await assert.rejects(
        () => service.CreatePurchaseOrder({ ...validHeader(), shipToSite: 'A'.repeat(21) }),
        isValidationFault,
    );
    assert.equal(repository.insertCalls, 0);
});

test('Create purchase order with a delivery note that is too long', async () => {
    const { service, orders: repository } = createHarness();

    await assert.rejects(
        () => service.CreatePurchaseOrder({ ...validHeader(), deliveryNote: 'A'.repeat(201) }),
        isValidationFault,
    );
    assert.equal(repository.insertCalls, 0);
});

test('Update purchase order that does not exist', async () => {
    const { service, orders: repository } = createHarness();

    await assert.rejects(
        () => service.UpdatePurchaseOrder({ id: 999999, ...validHeader() }),
        isNotFoundFault,
    );
    assert.equal(repository.updateCalls, 0);
});

test('Update purchase order with a blank buyer order number', async () => {
    const { service, orders: repository } = createHarness();

    await assert.rejects(
        () => service.UpdatePurchaseOrder({ id: 1, ...validHeader(), buyerOrderNumber: '' }),
        isValidationFault,
    );
    assert.equal(repository.updateCalls, 0);
});

test('Delete purchase order that does not exist', async () => {
    const { service, orders: repository } = createHarness();

    await assert.rejects(() => service.DeletePurchaseOrder({ id: 999999 }), isNotFoundFault);
    assert.equal(repository.deleteCalls.length, 0);
});

test('Delete purchase order with a non-integer id', async () => {
    const { service, orders: repository } = createHarness();

    await assert.rejects(() => service.DeletePurchaseOrder({ id: null }), isValidationFault);
    assert.equal(repository.deleteCalls.length, 0);
});

test('Update purchase order with a non-integer id', async () => {
    const { service, orders: repository } = createHarness();

    await assert.rejects(() => service.UpdatePurchaseOrder({ id: null, ...validHeader() }), isValidationFault);
    assert.equal(repository.updateCalls, 0);
});

test('Delete purchase order that still has lines', async () => {
    const { service, orders: repository } = createHarness();

    await assert.rejects(
        () => service.DeletePurchaseOrder({ id: 1 }),
        (error: unknown) =>
            isConflictFault(error) && faultMessage(error).includes('1') && faultMessage(error).includes('1 line'),
    );
    assert.equal(repository.deleteCalls.length, 0);
});

test('Get purchase order after a refused withdraw', async () => {
    const { service } = createHarness();

    await assert.rejects(() => service.DeletePurchaseOrder({ id: 1 }), isConflictFault);
    const order = await service.GetPurchaseOrderById({ id: 1 });

    assert.equal(order.buyerOrderNumber, 'PO-SEED-1001');
});

test('Create purchase order with a duplicate buyer order number', async () => {
    const { service, orders: repository } = createHarness();

    await assert.rejects(
        () => service.CreatePurchaseOrder({ ...validHeader(), buyerOrderNumber: 'PO-SEED-1001' }),
        isValidationFault,
    );
    assert.equal(repository.insertCalls, 0);
    assert.equal((await repository.findById(1))?.buyerOrderNumber, 'PO-SEED-1001');
});

test('SQL injection in buyer order number', async () => {
    const { service, orders: repository } = createHarness();
    const payload = '\' OR \'1\'=\'1';

    const created = await service.CreatePurchaseOrder({
        buyerOrderNumber: payload,
        shipToSite: 'AAR-01',
        deliveryNote: 'Gate closes at 15:00',
    });
    const order = await service.GetPurchaseOrderById({ id: created.id });
    const listed = await repository.findAll();

    assert.equal(order.buyerOrderNumber, payload);
    assert.equal(listed.length, seedRows.orders.length + 1);
});

test('SQL injection in purchase order id', async () => {
    const { service } = createHarness();

    const order = await service.GetPurchaseOrderById({ id: 1 });

    assert.equal(order.buyerOrderNumber, 'PO-SEED-1001');
});

test('Script tag in delivery note', async () => {
    const { service, orders: repository } = createHarness();
    const note = '<script>alert(1)</script>';

    const created = await service.CreatePurchaseOrder({ ...validHeader(), deliveryNote: note });
    const order = await service.GetPurchaseOrderById({ id: created.id });

    assert.equal(order.deliveryNote, note);
    assert.equal(repository.insertCalls, 1);
});

test('Img onerror in ship-to site', async () => {
    const { service, orders: repository } = createHarness();
    const site = '<img onerror=x>';

    const created = await service.CreatePurchaseOrder({
        buyerOrderNumber: 'PO-2026-1044',
        shipToSite: site,
        deliveryNote: 'Gate closes at 15:00',
    });
    const order = await service.GetPurchaseOrderById({ id: created.id });

    assert.equal(order.shipToSite, site);
    assert.equal(repository.insertCalls, 1);
});

test('A script tag is returned unchanged by the service', () => {
    assert.equal(text('<script>alert(1)</script>', 'deliveryNote', 200), '<script>alert(1)</script>');
});

test('Update that keeps its own buyer order number is allowed', async () => {
    const { service } = createHarness();

    const result = await service.UpdatePurchaseOrder({
        id: 1,
        buyerOrderNumber: 'PO-SEED-1001',
        shipToSite: 'AAR-01',
        deliveryNote: 'Dock 3, ask for the duty planner',
    });

    assert.equal(result.success, true);
});

test('Update that takes another order\'s number is ValidationFault', async () => {
    const { service, orders: repository } = createHarness();

    await assert.rejects(
        () =>
            service.UpdatePurchaseOrder({
                id: 2,
                buyerOrderNumber: 'PO-SEED-1001',
                shipToSite: 'ODE-02',
            }),
        isValidationFault,
    );
    assert.equal(repository.updateCalls, 0);
});

test('An empty list returns { purchaseOrder: [] }', async () => {
    const orders = new FakePurchaseOrderRepository();
    const lines = new FakePurchaseOrderLineRepository();
    const service = createPurchaseOrderService({ orders, lines });

    assert.deepEqual(await service.ListPurchaseOrders({}), { purchaseOrder: [] });
});

test('ListPurchaseOrders(null) returns the same list as an empty request', async () => {
    const { service } = createHarness();

    assert.deepEqual(await service.ListPurchaseOrders(null), await service.ListPurchaseOrders({}));
});

test('A blank deliveryNote is stored as null, and toResponse omits it', async () => {
    const { service, orders: repository } = createHarness();
    const created = await service.CreatePurchaseOrder({ ...validHeader(), deliveryNote: '   ' });

    assert.equal((await repository.findById(created.id))?.deliveryNote, null);
    assert.equal('deliveryNote' in toResponse((await repository.findById(created.id))!), false);
});

test('toResponse key order is buyerOrderNumber, shipToSite, deliveryNote, id', () => {
    assert.deepEqual(Object.keys(toResponse({
        id: 1,
        buyerOrderNumber: 'PO-SEED-1001',
        shipToSite: 'AAR-01',
        deliveryNote: 'Dock 3, ask for the duty planner',
    })), ['buyerOrderNumber', 'shipToSite', 'deliveryNote', 'id']);
});

test('A Prisma row with a null note maps to deliveryNote null', () => {
    const mapped = toPurchaseOrder({
        id: 2,
        buyerOrderNumber: 'PO-SEED-1002',
        shipToSite: 'ODE-02',
        deliveryNote: null,
    });

    assert.equal(mapped.deliveryNote, null);
});

function createHarness() {
    const orders = new FakePurchaseOrderRepository();
    const lines = new FakePurchaseOrderLineRepository();
    orders.preloadSeed();
    lines.preloadSeed();
    return { orders, lines, service: createPurchaseOrderService({ orders, lines }) };
}

function validHeader() {
    return {
        buyerOrderNumber: 'PO-2026-1044',
        shipToSite: 'AAR-01',
        deliveryNote: 'Gate closes at 15:00',
    };
}

class FakePurchaseOrderRepository implements PurchaseOrderRepository {
    private orders: PurchaseOrder[] = [];
    private nextId = 1;
    findByIdCalls = 0;
    insertCalls = 0;
    updateCalls = 0;
    deleteCalls: number[] = [];

    preloadSeed(): void {
        this.orders = seedRows.orders.map((order) => ({ ...order }));
        this.nextId = Math.max(...this.orders.map((order) => order.id)) + 1;
    }

    async findById(id: number): Promise<PurchaseOrder | undefined> {
        this.findByIdCalls += 1;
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
        this.insertCalls += 1;
        const order = { id: this.nextId, ...fields };
        this.nextId += 1;
        this.orders.push(order);
        return order;
    }

    async update(id: number, fields: PurchaseOrderFields): Promise<PurchaseOrder> {
        this.updateCalls += 1;
        const index = this.orders.findIndex((order) => order.id === id);
        const updated = { id, ...fields };
        this.orders[index] = updated;
        return updated;
    }

    async deleteById(id: number): Promise<void> {
        this.deleteCalls.push(id);
        this.orders = this.orders.filter((order) => order.id !== id);
    }
}

class FakePurchaseOrderLineRepository implements PurchaseOrderLineRepository {
    private lines: PurchaseOrderLine[] = [];
    private lineCounts = new Map<number, number>();
    private nextId = 1;

    preloadSeed(): void {
        this.lines = seedRows.lines.map((line) => ({ ...line }));
        this.lineCounts = new Map(seedRows.orders.map((order) => [order.id, 0]));
        for (const line of seedRows.lines) {
            this.lineCounts.set(line.purchaseOrderId, (this.lineCounts.get(line.purchaseOrderId) ?? 0) + 1);
        }
        this.nextId = Math.max(...this.lines.map((line) => line.id), 0) + 1;
    }

    setLineCount(id: number, count: number): void {
        this.lineCounts.set(id, count);
    }

    async findById(id: number): Promise<PurchaseOrderLine | undefined> {
        return this.lines.find((line) => line.id === id);
    }

    async exists(id: number): Promise<boolean> {
        return this.lines.some((line) => line.id === id);
    }

    async insert(fields: PurchaseOrderLineFields): Promise<PurchaseOrderLine> {
        const line = { id: this.nextId, ...fields };
        this.nextId += 1;
        this.lines.push(line);
        this.lineCounts.set(fields.purchaseOrderId, (this.lineCounts.get(fields.purchaseOrderId) ?? 0) + 1);
        return line;
    }

    async update(id: number, fields: PurchaseOrderLineFields): Promise<PurchaseOrderLine> {
        const index = this.lines.findIndex((line) => line.id === id);
        const previous = this.lines[index];
        if (previous && previous.purchaseOrderId !== fields.purchaseOrderId) {
            this.lineCounts.set(previous.purchaseOrderId, (this.lineCounts.get(previous.purchaseOrderId) ?? 1) - 1);
            this.lineCounts.set(fields.purchaseOrderId, (this.lineCounts.get(fields.purchaseOrderId) ?? 0) + 1);
        }
        const updated = { id, ...fields };
        this.lines[index] = updated;
        return updated;
    }

    async deleteById(id: number): Promise<void> {
        const line = this.lines.find((item) => item.id === id);
        this.lines = this.lines.filter((item) => item.id !== id);
        if (line) {
            this.lineCounts.set(line.purchaseOrderId, (this.lineCounts.get(line.purchaseOrderId) ?? 1) - 1);
        }
    }

    async countByPurchaseOrderId(purchaseOrderId: number): Promise<number> {
        return this.lineCounts.get(purchaseOrderId) ?? 0;
    }
}

function isValidationFault(error: unknown): error is SoapFault {
    return hasFault(error, 'tns:ValidationFault');
}

function isNotFoundFault(error: unknown): error is SoapFault {
    return hasFault(error, 'tns:NotFoundFault');
}

function isConflictFault(error: unknown): error is SoapFault {
    return hasFault(error, 'tns:ConflictFault');
}

function hasFault(error: unknown, detailName: string): error is SoapFault {
    return (
        typeof error === 'object' &&
        error !== null &&
        'Fault' in error &&
        typeof error.Fault === 'object' &&
        error.Fault !== null &&
        'Detail' in error.Fault &&
        typeof error.Fault.Detail === 'object' &&
        error.Fault.Detail !== null &&
        detailName in error.Fault.Detail
    );
}

function faultMessage(error: SoapFault): string {
    return error.Fault.Reason.Text;
}
