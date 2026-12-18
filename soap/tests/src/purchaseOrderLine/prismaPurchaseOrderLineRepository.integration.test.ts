import 'dotenv/config';

import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { connectDatabase } from '../../../database/connection.js';
import { PrismaPurchaseOrderRepository } from '../../../src/purchaseOrder/prismaPurchaseOrderRepository.js';
import { PrismaPurchaseOrderLineRepository } from '../../../src/purchaseOrderLine/prismaPurchaseOrderLineRepository.js';

const db = connectDatabase();
const orders = new PrismaPurchaseOrderRepository(db);
const lines = new PrismaPurchaseOrderLineRepository(db);
const createdLineIds: number[] = [];

after(async () => {
    await db.$disconnect();
});

test('The purchase-order line repository inserts, counts, updates, and deletes under seed order 2', async () => {
    try {
        const created = await lines.insert({
            purchaseOrderId: 2,
            articleNumber: '6204-2RSH',
            quantity: 40,
        });
        createdLineIds.push(created.id);

        assert.equal((await lines.findById(created.id))?.articleNumber, '6204-2RSH');
        assert.equal(await lines.countByPurchaseOrderId(2), 1);
        assert.equal(await lines.exists(created.id), true);

        const updated = await lines.update(created.id, {
            purchaseOrderId: 2,
            articleNumber: '6205-2RSH',
            quantity: 24,
        });
        assert.equal(updated.articleNumber, '6205-2RSH');
        assert.equal(updated.quantity, 24);

        await lines.deleteById(created.id);
        createdLineIds.splice(createdLineIds.indexOf(created.id), 1);
        assert.equal(await lines.findById(created.id), undefined);
        assert.equal(await lines.countByPurchaseOrderId(2), 0);
        assert.equal((await lines.findById(1))?.articleNumber, '6204-2RSH');
        assert.equal((await lines.findById(1))?.purchaseOrderId, 1);
    } finally {
        for (const id of createdLineIds) {
            if (id !== 1 && (await lines.exists(id))) {
                await lines.deleteById(id);
            }
        }
    }
});

test('Deleting seed order 1 while line 1 exists is rejected by the database', async () => {
    await assert.rejects(() => orders.deleteById(1));

    assert.equal((await orders.findById(1))?.buyerOrderNumber, 'PO-SEED-1001');
    assert.equal((await lines.findById(1))?.articleNumber, '6204-2RSH');
    assert.equal(await lines.countByPurchaseOrderId(1), 1);
});
