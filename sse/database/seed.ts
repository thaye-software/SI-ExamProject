import 'dotenv/config';

import { connectDatabase } from './connection.js';
import type { Prisma } from './generated/prisma/client.js';
import { chatPayload } from '../src/chat/chatTypes.js';
import { orderPayload, type Order, type OrderStatus } from '../src/order/orderTypes.js';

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

type SeedMessage = {
    role: 'CUSTOMER' | 'COURIER';
    senderId: number;
    text: string;
    sentAt: Date;
};

type SeedOrder = {
    id: number;
    customerId: number;
    courierId: number;
    items: string[];
    deliveryAddress: string;
    status: OrderStatus;
    createdAt: Date;
    messages: SeedMessage[];
};

// Same story as grpc/database/seed.ts. Negative tests use order 1:
// customer 1, courier 1, already PICKED_UP.
const orders: SeedOrder[] = [
    {
        id: 1,
        customerId: 1,
        courierId: 1,
        items: ['Margherita pizza', 'Tiramisu'],
        deliveryAddress: 'Jagtvej 69, 2200 København N',
        status: 'PICKED_UP',
        createdAt: minutesAgo(20),
        messages: [
            { role: 'COURIER', senderId: 1, text: 'Picked up your order, about 10 minutes away.', sentAt: minutesAgo(8) },
            { role: 'CUSTOMER', senderId: 1, text: 'Great, the door code is 1234.', sentAt: minutesAgo(7) },
        ],
    },
    {
        id: 2,
        customerId: 5,
        courierId: 2,
        items: ['Pad thai'],
        deliveryAddress: 'Nørrebrogade 120, 2200 København N',
        status: 'PREPARING',
        createdAt: minutesAgo(45),
        messages: [{ role: 'CUSTOMER', senderId: 5, text: 'Please ring twice.', sentAt: minutesAgo(40) }],
    },
    {
        id: 3,
        customerId: 2,
        courierId: 1,
        items: ['Falafel wrap', 'Lemonade'],
        deliveryAddress: 'Istedgade 18, 1650 København V',
        status: 'DELIVERED',
        createdAt: minutesAgo(90),
        messages: [{ role: 'COURIER', senderId: 1, text: 'Outside now.', sentAt: minutesAgo(70) }],
    },
];

function statusSteps(status: OrderStatus): OrderStatus[] {
    if (status === 'PREPARING') {
        return [];
    }
    if (status === 'PICKED_UP') {
        return ['PICKED_UP'];
    }
    return ['PICKED_UP', 'DELIVERED'];
}

async function main(): Promise<void> {
    if (process.argv.includes('--if-empty') && (await db.customer.count()) > 0) {
        console.log('Database already has data; skipping seed');
        return;
    }

    await db.$executeRaw`TRUNCATE order_event, chat_message, "order", courier, customer RESTART IDENTITY CASCADE`;

    await db.customer.createMany({ data: customers });
    await db.courier.createMany({ data: couriers });

    for (const seed of orders) {
        const created = await db.order.create({
            data: {
                id: seed.id,
                customerId: seed.customerId,
                courierId: seed.courierId,
                items: seed.items,
                deliveryAddress: seed.deliveryAddress,
                status: seed.status,
                createdAt: seed.createdAt,
            },
        });

        const preparing: Order = {
            id: created.id,
            customerId: created.customerId,
            courierId: created.courierId,
            items: created.items,
            deliveryAddress: created.deliveryAddress,
            status: 'PREPARING',
            createdAt: created.createdAt,
        };

        await db.orderEvent.create({
            data: {
                orderId: created.id,
                eventType: 'ORDER',
                payload: orderPayload(preparing) as Prisma.InputJsonValue,
                createdAt: seed.createdAt,
            },
        });

        for (const status of statusSteps(seed.status)) {
            await db.orderEvent.create({
                data: {
                    orderId: created.id,
                    eventType: 'STATUS',
                    payload: {
                        orderId: created.id,
                        status,
                        courierId: created.courierId,
                        changedAt: seed.createdAt.toISOString(),
                    },
                    createdAt: seed.createdAt,
                },
            });
        }

        for (const message of seed.messages) {
            const saved = await db.chatMessage.create({
                data: {
                    orderId: created.id,
                    role: message.role,
                    senderId: message.senderId,
                    text: message.text,
                    sentAt: message.sentAt,
                },
            });
            await db.orderEvent.create({
                data: {
                    orderId: created.id,
                    eventType: 'CHAT',
                    payload: chatPayload({
                        id: saved.id,
                        orderId: saved.orderId,
                        role: saved.role,
                        senderId: saved.senderId,
                        text: saved.text,
                        sentAt: saved.sentAt,
                    }) as Prisma.InputJsonValue,
                    createdAt: message.sentAt,
                },
            });
        }
    }

    // Move each id sequence past the seeded rows. Tagged templates keep these
    // queries parameterised; the table names are fixed, not input.
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('customer', 'id'), (SELECT MAX(id) FROM customer))`;
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('courier', 'id'), (SELECT MAX(id) FROM courier))`;
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('"order"', 'id'), (SELECT MAX(id) FROM "order"))`;
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('chat_message', 'id'), (SELECT MAX(id) FROM chat_message))`;
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('order_event', 'id'), (SELECT MAX(id) FROM order_event))`;

    console.log('Seeded customers 1-6, couriers 1-2, and orders 1-3 with status, chat messages and order events');
}

main()
    .catch((error: unknown) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
