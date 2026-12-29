import 'dotenv/config';

import { db } from './connection.js';

const orders = [
    { id: 1, buyerOrderNumber: 'PO-SEED-1001', shipToSite: 'AAR-01', deliveryNote: 'Dock 3, ask for the duty planner' },
    { id: 2, buyerOrderNumber: 'PO-SEED-1002', shipToSite: 'ODE-02', deliveryNote: null },
];

const lines = [{ id: 1, purchaseOrderId: 1, articleNumber: '6204-2RSH', quantity: 10 }];

async function main(): Promise<void> {
    if (process.argv.includes('--if-empty') && (await db.purchaseOrder.count()) > 0) {
        console.log('Database already has data; skipping seed');
        return;
    }

    await db.$executeRaw`TRUNCATE purchase_order_line, purchase_order RESTART IDENTITY CASCADE`;

    await db.purchaseOrder.createMany({ data: orders });
    await db.purchaseOrderLine.createMany({ data: lines });

    // Move each id sequence past the seeded rows. Tagged templates keep these
    // queries parameterised; the table names are fixed, not input.
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('purchase_order', 'id'), (SELECT MAX(id) FROM purchase_order))`;
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('purchase_order_line', 'id'), (SELECT MAX(id) FROM purchase_order_line))`;

    console.log('Seeded purchase orders 1-2 and line 1');
}

main()
    .catch((error: unknown) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
