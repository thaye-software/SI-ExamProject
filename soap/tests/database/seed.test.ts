import assert from 'node:assert/strict';
import { test } from 'node:test';

import { seedRows } from '../../database/seed.js';

test('Order 1 has a delivery note and is the parent of line 1', () => {
    const order = seedRows.orders[0];
    const line = seedRows.lines[0];

    assert.equal(order.deliveryNote, 'Dock 3, ask for the duty planner');
    assert.equal(line.purchaseOrderId, order.id);
});

test('Order 2 has no delivery note and no lines', () => {
    const order = seedRows.orders[1];

    assert.equal(order.deliveryNote, null);
    assert.equal(
        seedRows.lines.filter((line) => line.purchaseOrderId === order.id).length,
        0,
    );
});

test('Line 1 is article 6204-2RSH with quantity 10', () => {
    const line = seedRows.lines[0];

    assert.equal(line.articleNumber, '6204-2RSH');
    assert.equal(line.quantity, 10);
});

test('Ids are 1, 2, and 1', () => {
    assert.equal(seedRows.orders[0].id, 1);
    assert.equal(seedRows.orders[1].id, 2);
    assert.equal(seedRows.lines[0].id, 1);
});
