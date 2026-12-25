import 'dotenv/config';

import type { Prisma } from './generated/prisma/client.js';
import { connectDatabase } from './connection.js';

const db = connectDatabase();

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

const customers = [
    { id: 1, name: 'Emma Jensen' },
    { id: 2, name: 'Lucas Nielsen' },
    { id: 3, name: 'Ida Christensen' },
    { id: 4, name: 'Noah Andersen' },
    { id: 5, name: 'Clara Sørensen' },
    { id: 6, name: 'William Rasmussen' },
];

const couriers = [
    { id: 1, name: 'Sofie Hansen' },
    { id: 2, name: 'Mads Larsen' },
];

// Same story as grpc/database/seed.ts. Negative chat tests use order 1:
// customer 1, courier 1.
const orders: Prisma.OrderUncheckedCreateInput[] = [
    {
        id: 1,
        customerId: 1,
        courierId: 1,
        items: ['Margherita pizza', 'Tiramisu'],
        deliveryAddress: 'Jagtvej 69, 2200 København N',
        createdAt: minutesAgo(20),
        chatMessages: {
            create: [
                { role: 'COURIER', senderId: 1, text: 'Picked up your order, about 10 minutes away.', sentAt: minutesAgo(8) },
                { role: 'CUSTOMER', senderId: 1, text: 'Great, the door code is 1234.', sentAt: minutesAgo(7) },
            ],
        },
    },
    {
        id: 2,
        customerId: 5,
        courierId: 2,
        items: ['Pad thai'],
        deliveryAddress: 'Nørrebrogade 120, 2200 København N',
        createdAt: minutesAgo(45),
        chatMessages: { create: [{ role: 'CUSTOMER', senderId: 5, text: 'Please ring twice.', sentAt: minutesAgo(40) }] },
    },
    {
        id: 3,
        customerId: 2,
        courierId: 1,
        items: ['Falafel wrap', 'Lemonade'],
        deliveryAddress: 'Istedgade 18, 1650 København V',
        createdAt: minutesAgo(90),
        chatMessages: { create: [{ role: 'COURIER', senderId: 1, text: 'Outside now.', sentAt: minutesAgo(70) }] },
    },
];

async function main(): Promise<void> {
    if (process.argv.includes('--if-empty') && (await db.customer.count()) > 0) {
        console.log('Database already has data; skipping seed');
        return;
    }

    await db.$executeRaw`TRUNCATE chat_message, "order", courier, customer RESTART IDENTITY CASCADE`;

    await db.customer.createMany({ data: customers });
    await db.courier.createMany({ data: couriers });
    for (const order of orders) {
        await db.order.create({ data: order });
    }

    // Move each id sequence past the seeded rows. Tagged templates keep these
    // queries parameterised; the table names are fixed, not input.
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('customer', 'id'), (SELECT MAX(id) FROM customer))`;
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('courier', 'id'), (SELECT MAX(id) FROM courier))`;
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('"order"', 'id'), (SELECT MAX(id) FROM "order"))`;
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('chat_message', 'id'), (SELECT MAX(id) FROM chat_message))`;

    console.log('Seeded customers 1-6, couriers 1-2, and orders 1-3 with chat messages');
}

main()
    .catch((error: unknown) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
