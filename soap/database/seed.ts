import 'dotenv/config';

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { connectDatabase } from './connection.js';

export const seedRows = {
    orders: [
        {
            id: 1,
            buyerOrderNumber: 'PO-SEED-1001',
            shipToSite: 'AAR-01',
            deliveryNote: 'Dock 3, ask for the duty planner',
        },
        {
            id: 2,
            buyerOrderNumber: 'PO-SEED-1002',
            shipToSite: 'ODE-02',
            deliveryNote: null,
        },
    ],
    lines: [
        {
            id: 1,
            purchaseOrderId: 1,
            articleNumber: '6204-2RSH',
            quantity: 10,
        },
    ],
};

async function main(): Promise<void> {
    const db = connectDatabase();

    try {
        if (process.argv.includes('--if-empty') && (await db.purchaseOrder.count()) > 0) {
            console.log('Database already has data; skipping seed');
            return;
        }

        await db.$executeRaw`TRUNCATE purchase_order_line, purchase_order RESTART IDENTITY CASCADE`;

        await db.purchaseOrder.createMany({
            data: seedRows.orders.map((order) => ({ ...order })),
        });
        await db.purchaseOrderLine.createMany({
            data: seedRows.lines.map((line) => ({ ...line })),
        });

        // Move each id sequence past the seeded rows. Tagged templates keep these
        // queries parameterised; the table names are fixed, not input.
        await db.$executeRaw`SELECT setval(pg_get_serial_sequence('purchase_order', 'id'), (SELECT MAX(id) FROM purchase_order))`;
        await db.$executeRaw`SELECT setval(pg_get_serial_sequence('purchase_order_line', 'id'), (SELECT MAX(id) FROM purchase_order_line))`;

        console.log('Seeded purchase orders 1-2 and line 1');
    } finally {
        await db.$disconnect();
    }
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
