import 'dotenv/config';

import type { Database } from './connection.js';
import type { Prisma } from './generated/prisma/client.js';
import { connectShards, SHARD_COUNT } from './shards.js';

const shards = connectShards();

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

// Customers 1, 5 and 2 are on shards 0, 1 and 2, so each order is the first
// on its shard and gets ids 1, 2 and 3. The Postman tests use order 1.
const orders: Prisma.OrderUncheckedCreateInput[] = [
    {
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
        customerId: 5,
        courierId: 2,
        items: ['Pad thai'],
        deliveryAddress: 'Nørrebrogade 120, 2200 København N',
        createdAt: minutesAgo(45),
        chatMessages: { create: [{ role: 'CUSTOMER', senderId: 5, text: 'Please ring twice.', sentAt: minutesAgo(40) }] },
    },
    {
        customerId: 2,
        courierId: 1,
        items: ['Falafel wrap', 'Lemonade'],
        deliveryAddress: 'Istedgade 18, 1650 København V',
        createdAt: minutesAgo(90),
        chatMessages: { create: [{ role: 'COURIER', senderId: 1, text: 'Outside now.', sentAt: minutesAgo(70) }] },
    },
];

// Empties a shard and starts its order ids in its own lane: shard s hands out
// s + 1, then counts up by SHARD_COUNT (see shardForOrder).
async function resetShard(db: Database, shard: number): Promise<void> {
    await db.$executeRaw`TRUNCATE chat_message, "order", courier, customer RESTART IDENTITY CASCADE`;
    // ALTER SEQUENCE takes no bind parameters. Both values are numbers from this file, not input.
    await db.$executeRawUnsafe(`ALTER SEQUENCE order_id_seq INCREMENT BY ${SHARD_COUNT} RESTART WITH ${shard + 1}`);
}

async function main(): Promise<void> {
    const counts = await Promise.all(shards.all.map((db) => db.customer.count()));
    if (process.argv.includes('--if-empty') && counts.some((count) => count > 0)) {
        console.log('Shards already have data; skipping seed');
        return;
    }

    await Promise.all(shards.all.map(resetShard));
    // Couriers are copied to every shard, customers and orders go to the customer's shard.
    await Promise.all(shards.all.map((db) => db.courier.createMany({ data: couriers })));
    await Promise.all(customers.map((customer) => shards.forCustomer(customer.id).customer.create({ data: customer })));
    await Promise.all(orders.map((order) => shards.forCustomer(order.customerId).order.create({ data: order })));

    console.log('Seeded customers 1-6, couriers 1-2 on every shard, and orders 1-3 with chat messages');
}

main()
    .catch((error: unknown) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => shards.disconnect());
