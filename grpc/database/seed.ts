import 'dotenv/config';

import { connectDatabase } from './connection.js';

const db = connectDatabase();

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

async function main(): Promise<void> {
    if (process.argv.includes('--if-empty') && (await db.customer.count()) > 0) {
        console.log('Database already has data; skipping seed');
        return;
    }

    await db.$executeRaw`TRUNCATE chat_message, "order", courier, customer RESTART IDENTITY CASCADE`;

    await db.customer.createMany({
        data: [
            { id: 1, name: 'Emma Jensen' },
            { id: 2, name: 'Lucas Nielsen' },
        ],
    });

    await db.courier.createMany({
        data: [
            { id: 1, name: 'Sofie Hansen' },
            { id: 2, name: 'Mads Larsen' },
        ],
    });

    await db.order.create({
        data: {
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
    });

    // Move each id sequence past the seeded rows. Tagged templates keep these
    // queries parameterised; the table names are fixed, not input.
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('customer', 'id'), (SELECT MAX(id) FROM customer))`;
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('courier', 'id'), (SELECT MAX(id) FROM courier))`;
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('"order"', 'id'), (SELECT MAX(id) FROM "order"))`;

    console.log('Seeded customers 1-2, couriers 1-2 and order 1 with two chat messages');
}

main()
    .catch((error: unknown) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
