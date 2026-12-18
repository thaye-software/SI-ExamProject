import assert from 'node:assert/strict';
import { test } from 'node:test';

import { seedRows } from '../../../database/seed.js';
import type {
    PurchaseOrder,
    PurchaseOrderFields,
    PurchaseOrderRepository,
} from '../../../src/purchaseOrder/purchaseOrderTypes.js';
import { createPurchaseOrderLineService, toResponse } from '../../../src/purchaseOrderLine/purchaseOrderLineService.js';
import type {
    PurchaseOrderLine,
    PurchaseOrderLineFields,
    PurchaseOrderLineRepository,
} from '../../../src/purchaseOrderLine/purchaseOrderLineTypes.js';
import type { SoapFault } from '../../../src/shared/faults.js';

test('Create purchase order line', async () => {
    const { service } = createHarness();

    const created = await service.CreatePurchaseOrderLine({
        purchaseOrderId: 2,
        articleNumber: '6204-2RSH',
        quantity: 40,
    });

    assert.equal(typeof created.id, 'number');
});

test('Get purchase order line', async () => {
    const { service } = createHarness();
    const created = await service.CreatePurchaseOrderLine(validLine());

    const line = await service.GetPurchaseOrderLineById({ id: created.id });

    assert.equal(line.articleNumber, '6204-2RSH');
    assert.equal(line.quantity, 40);
    assert.equal(line.purchaseOrderId, 2);
});

test('Update purchase order line', async () => {
    const { service, lines } = createHarness();
    const created = await service.CreatePurchaseOrderLine(validLine());

    const result = await service.UpdatePurchaseOrderLine({
        id: created.id,
        purchaseOrderId: 2,
        articleNumber: '6204-2RSH',
        quantity: 24,
    });
    const stored = await lines.findById(created.id);

    assert.equal(result.success, true);
    assert.equal(result.message, `Purchase order line ${created.id} updated`);
    assert.equal(stored?.quantity, 24);
    assert.equal(stored?.articleNumber, '6204-2RSH');
    assert.equal(stored?.purchaseOrderId, 2);
});

test('Get purchase order line after update', async () => {
    const { service } = createHarness();
    const created = await service.CreatePurchaseOrderLine(validLine());
    await service.UpdatePurchaseOrderLine({
        id: created.id,
        purchaseOrderId: 2,
        articleNumber: '6204-2RSH',
        quantity: 24,
    });

    const line = await service.GetPurchaseOrderLineById({ id: created.id });

    assert.equal(line.quantity, 24);
});

test('Update line moves to another purchase order', async () => {
    const { service } = createHarness();
    const created = await service.CreatePurchaseOrderLine(validLine());

    const moved = await service.UpdatePurchaseOrderLine({
        id: created.id,
        purchaseOrderId: 1,
        articleNumber: '6204-2RSH',
        quantity: 40,
    });
    const afterMove = await service.GetPurchaseOrderLineById({ id: created.id });
    const restored = await service.UpdatePurchaseOrderLine({
        id: created.id,
        purchaseOrderId: 2,
        articleNumber: '6204-2RSH',
        quantity: 40,
    });

    assert.equal(moved.success, true);
    assert.equal(afterMove.purchaseOrderId, 1);
    assert.equal(restored.success, true);
    assert.equal((await service.GetPurchaseOrderLineById({ id: created.id })).purchaseOrderId, 2);
});

test('Delete purchase order line', async () => {
    const { service, lines } = createHarness();
    const created = await service.CreatePurchaseOrderLine(validLine());

    const result = await service.DeletePurchaseOrderLine({ id: created.id });

    assert.equal(lines.deleteCalls.includes(created.id), true);
    assert.equal(result.success, true);
    assert.equal(result.message, `Purchase order line ${created.id} deleted`);
});

test('Get purchase order line after delete', async () => {
    const { service } = createHarness();
    const created = await service.CreatePurchaseOrderLine(validLine());
    await service.DeletePurchaseOrderLine({ id: created.id });

    await assert.rejects(() => service.GetPurchaseOrderLineById({ id: created.id }), isNotFoundFault);
});

test('Create line with a blank article number', async () => {
    const { service, lines } = createHarness();

    await assert.rejects(
        () => service.CreatePurchaseOrderLine({ ...validLine(), articleNumber: '' }),
        isValidationFault,
    );
    assert.equal(lines.insertCalls, 0);
});

test('Create line with an article number that is too long', async () => {
    const { service, lines } = createHarness();

    await assert.rejects(
        () => service.CreatePurchaseOrderLine({ ...validLine(), articleNumber: 'A'.repeat(33) }),
        isValidationFault,
    );
    assert.equal(lines.insertCalls, 0);
});

test('Create line with quantity 0', async () => {
    const { service, lines } = createHarness();

    await assert.rejects(() => service.CreatePurchaseOrderLine({ ...validLine(), quantity: 0 }), isValidationFault);
    assert.equal(lines.insertCalls, 0);
});

test('Create line with quantity 10000', async () => {
    const { service, lines } = createHarness();

    await assert.rejects(
        () => service.CreatePurchaseOrderLine({ ...validLine(), quantity: 10000 }),
        isValidationFault,
    );
    assert.equal(lines.insertCalls, 0);
});

test('Create line with a quantity that is not an integer', async () => {
    const { service, lines } = createHarness();

    await assert.rejects(
        () => service.CreatePurchaseOrderLine({ ...validLine(), quantity: null }),
        isValidationFault,
    );
    assert.equal(lines.insertCalls, 0);
});

test('Create line for a purchase order that does not exist', async () => {
    const { service, lines } = createHarness();

    await assert.rejects(
        () => service.CreatePurchaseOrderLine({ ...validLine(), purchaseOrderId: 999999 }),
        (error: unknown) =>
            isValidationFault(error) &&
            !isNotFoundFault(error) &&
            faultMessage(error).includes('does not exist'),
    );
    assert.equal(lines.insertCalls, 0);
});

test('Create line with a non-integer purchase order id', async () => {
    const { service, lines, orders } = createHarness();

    await assert.rejects(
        () => service.CreatePurchaseOrderLine({ ...validLine(), purchaseOrderId: null }),
        isValidationFault,
    );
    assert.equal(orders.existsCalls, 0);
    assert.equal(lines.insertCalls, 0);
});

test('Get line that does not exist', async () => {
    const { service } = createHarness();

    await assert.rejects(() => service.GetPurchaseOrderLineById({ id: 999999 }), isNotFoundFault);
});

test('Get line with a non-integer id', async () => {
    const { service, lines } = createHarness();

    await assert.rejects(() => service.GetPurchaseOrderLineById({ id: null }), isValidationFault);
    assert.equal(lines.findByIdCalls, 0);
});

test('Update line that does not exist', async () => {
    const { service, lines } = createHarness();

    await assert.rejects(
        () => service.UpdatePurchaseOrderLine({ id: 999999, ...validLine() }),
        isNotFoundFault,
    );
    assert.equal(lines.updateCalls, 0);
});

test('Update line for a purchase order that does not exist', async () => {
    const { service, lines } = createHarness();

    await assert.rejects(
        () =>
            service.UpdatePurchaseOrderLine({
                id: 1,
                purchaseOrderId: 999999,
                articleNumber: '6204-2RSH',
                quantity: 10,
            }),
        (error: unknown) => isValidationFault(error) && !isNotFoundFault(error),
    );
    assert.equal(lines.updateCalls, 0);
});

test('Delete line that does not exist', async () => {
    const { service, lines } = createHarness();

    await assert.rejects(() => service.DeletePurchaseOrderLine({ id: 999999 }), isNotFoundFault);
    assert.equal(lines.deleteCalls.length, 0);
});

test('Delete line with a non-integer id', async () => {
    const { service, lines } = createHarness();

    await assert.rejects(() => service.DeletePurchaseOrderLine({ id: null }), isValidationFault);
    assert.equal(lines.deleteCalls.length, 0);
});

test('Update purchase order line with a non-integer id', async () => {
    const { service, lines } = createHarness();

    await assert.rejects(
        () => service.UpdatePurchaseOrderLine({ id: null, ...validLine() }),
        isValidationFault,
    );
    assert.equal(lines.updateCalls, 0);
});

test('Update line with a non-integer purchase order id', async () => {
    const { service, lines } = createHarness();

    await assert.rejects(
        () => service.UpdatePurchaseOrderLine({ id: 1, ...validLine(), purchaseOrderId: null }),
        isValidationFault,
    );
    assert.equal(lines.updateCalls, 0);
});

test('SQL injection in article number', async () => {
    const { service, lines } = createHarness();
    const payload = '\' OR \'1\'=\'1';

    const created = await service.CreatePurchaseOrderLine({ ...validLine(), articleNumber: payload });
    const line = await service.GetPurchaseOrderLineById({ id: created.id });

    assert.equal(line.articleNumber, payload);
    assert.equal(lines.rowCount(), seedRows.lines.length + 1);
});

test('Script tag in article number', async () => {
    const { service, lines } = createHarness();
    const article = '<script>alert(1)</script>';

    const created = await service.CreatePurchaseOrderLine({ ...validLine(), articleNumber: article });
    const line = await service.GetPurchaseOrderLineById({ id: created.id });

    assert.equal(line.articleNumber, article);
    assert.equal(lines.insertCalls, 1);
});

test('toResponse key order is purchaseOrderId, articleNumber, quantity, id', () => {
    assert.deepEqual(
        Object.keys(
            toResponse({
                id: 1,
                purchaseOrderId: 1,
                articleNumber: '6204-2RSH',
                quantity: 10,
            }),
        ),
        ['purchaseOrderId', 'articleNumber', 'quantity', 'id'],
    );
});

function createHarness() {
    const orders = new FakePurchaseOrderRepository();
    const lines = new FakePurchaseOrderLineRepository();
    orders.preloadSeed();
    lines.preloadSeed();
    return { orders, lines, service: createPurchaseOrderLineService({ lines, orders }) };
}

function validLine() {
    return {
        purchaseOrderId: 2,
        articleNumber: '6204-2RSH',
        quantity: 40,
    };
}

class FakePurchaseOrderRepository implements PurchaseOrderRepository {
    private orders: PurchaseOrder[] = [];
    existsCalls = 0;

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
        this.existsCalls += 1;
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
    private nextId = 1;
    findByIdCalls = 0;
    insertCalls = 0;
    updateCalls = 0;
    deleteCalls: number[] = [];

    preloadSeed(): void {
        this.lines = seedRows.lines.map((line) => ({ ...line }));
        this.nextId = Math.max(...this.lines.map((line) => line.id), 0) + 1;
    }

    rowCount(): number {
        return this.lines.length;
    }

    async findById(id: number): Promise<PurchaseOrderLine | undefined> {
        this.findByIdCalls += 1;
        return this.lines.find((line) => line.id === id);
    }

    async exists(id: number): Promise<boolean> {
        return this.lines.some((line) => line.id === id);
    }

    async insert(fields: PurchaseOrderLineFields): Promise<PurchaseOrderLine> {
        this.insertCalls += 1;
        const line = { id: this.nextId, ...fields };
        this.nextId += 1;
        this.lines.push(line);
        return line;
    }

    async update(id: number, fields: PurchaseOrderLineFields): Promise<PurchaseOrderLine> {
        this.updateCalls += 1;
        const index = this.lines.findIndex((line) => line.id === id);
        const updated = { id, ...fields };
        this.lines[index] = updated;
        return updated;
    }

    async deleteById(id: number): Promise<void> {
        this.deleteCalls.push(id);
        this.lines = this.lines.filter((line) => line.id !== id);
    }

    async countByPurchaseOrderId(purchaseOrderId: number): Promise<number> {
        return this.lines.filter((line) => line.purchaseOrderId === purchaseOrderId).length;
    }
}

function isValidationFault(error: unknown): error is SoapFault {
    return hasFault(error, 'tns:ValidationFault');
}

function isNotFoundFault(error: unknown): error is SoapFault {
    return hasFault(error, 'tns:NotFoundFault');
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
