import 'dotenv/config';

import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { connectDatabase } from '../../../database/connection.js';
import { PrismaPurchaseOrderRepository } from '../../../src/purchaseOrder/prismaPurchaseOrderRepository.js';

const db = connectDatabase();
const repository = new PrismaPurchaseOrderRepository(db);
const createdIds: number[] = [];

after(async () => {
    await db.$disconnect();
});

test('The purchase-order repository inserts, reads, updates, lists, rejects a duplicate number, and deletes', async () => {
    const firstNumber = `PO-INT-${Date.now()}-A`;
    const secondNumber = `PO-INT-${Date.now()}-B`;

    try {
        const first = await repository.insert({
            buyerOrderNumber: firstNumber,
            shipToSite: 'AAR-01',
            deliveryNote: 'Integration note',
        });
        createdIds.push(first.id);

        const second = await repository.insert({
            buyerOrderNumber: secondNumber,
            shipToSite: 'ODE-02',
            deliveryNote: null,
        });
        createdIds.push(second.id);

        const read = await repository.findById(first.id);
        assert.equal(read?.buyerOrderNumber, firstNumber);
        assert.equal(read?.deliveryNote, 'Integration note');

        const updated = await repository.update(first.id, {
            buyerOrderNumber: firstNumber,
            shipToSite: 'AAR-02',
            deliveryNote: 'Updated note',
        });
        assert.equal(updated.shipToSite, 'AAR-02');
        assert.equal(updated.deliveryNote, 'Updated note');

        const listed = (await repository.findAll()).filter((order) => createdIds.includes(order.id));
        assert.deepEqual(
            listed.map((order) => order.id),
            [...createdIds].sort((left, right) => left - right),
        );

        await assert.rejects(() =>
            repository.insert({
                buyerOrderNumber: 'PO-SEED-1001',
                shipToSite: 'AAR-01',
                deliveryNote: null,
            }),
        );

        await repository.deleteById(first.id);
        createdIds.splice(createdIds.indexOf(first.id), 1);
        assert.equal(await repository.findById(first.id), undefined);
        assert.equal((await repository.findById(1))?.buyerOrderNumber, 'PO-SEED-1001');
        assert.equal((await repository.findById(2))?.buyerOrderNumber, 'PO-SEED-1002');
    } finally {
        for (const id of createdIds) {
            if (id !== 1 && id !== 2 && (await repository.exists(id))) {
                await repository.deleteById(id);
            }
        }
    }
});
