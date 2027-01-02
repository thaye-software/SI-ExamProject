import 'dotenv/config';

import type { Database } from './connection.js';
import type { Prisma } from './generated/prisma/client.js';
import { customerShard, disconnectShards, shards } from './shards.js';

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

// The ids are fixed, because the Postman tests use them. A signup would call crypto.randomUUID() instead.
const customers = [
    { id: 'c220b796-817e-4d84-84bc-f2e2888d5ba1', name: 'Emma Jensen' },
    { id: '2a078bd9-b20c-4c17-b620-06de56d78aba', name: 'Lucas Nielsen' },
    { id: 'bee7e686-faaf-4658-b736-f669c999e2b6', name: 'Ida Christensen' },
    { id: '4c73a86b-318d-4837-b137-30e4f7d30c61', name: 'Noah Andersen' },
    { id: '254de255-8b1c-4884-beea-54b177207a3f', name: 'Clara Sørensen' },
    { id: '8871c4c2-8916-4ec4-80eb-c00235058b3e', name: 'William Rasmussen' },
];

const couriers = [
    { id: '2ddca362-15f7-4f3c-b700-78ee213fe88a', name: 'Sofie Hansen' },
    { id: '5def1049-f8d1-47f4-8887-4634794b2b4c', name: 'Mads Larsen' },
];

const [emma, lucas, , , clara] = customers;
const [sofie, mads] = couriers;

// Emma, Clara and Lucas are on shards 0, 1 and 2, so each order is the first
// on its shard and gets ids 1, 2 and 3. The Postman tests use order 1.
const orders: Prisma.OrderUncheckedCreateInput[] = [
    {
        customerId: emma.id,
        courierId: sofie.id,
        items: ['Margherita pizza', 'Tiramisu'],
        deliveryAddress: 'Jagtvej 69, 2200 København N',
        createdAt: minutesAgo(20),
        chatMessages: {
            create: [
                { role: 'COURIER', senderId: sofie.id, text: 'Picked up your order, about 10 minutes away.', sentAt: minutesAgo(8) },
                { role: 'CUSTOMER', senderId: emma.id, text: 'Great, the door code is 4821.', sentAt: minutesAgo(7) },
            ],
        },
    },
    {
        customerId: clara.id,
        courierId: mads.id,
        items: ['Pad thai'],
        deliveryAddress: 'Nørrebrogade 120, 2200 København N',
        createdAt: minutesAgo(45),
        chatMessages: { create: [{ role: 'CUSTOMER', senderId: clara.id, text: 'Please ring twice.', sentAt: minutesAgo(40) }] },
    },
    {
        customerId: lucas.id,
        courierId: sofie.id,
        items: ['Falafel wrap', 'Lemonade'],
        deliveryAddress: 'Istedgade 18, 1650 København V',
        createdAt: minutesAgo(90),
        chatMessages: { create: [{ role: 'COURIER', senderId: sofie.id, text: 'Outside now.', sentAt: minutesAgo(70) }] },
    },
];

// Empties a shard and starts its order ids in its own lane: shard s hands out
// s + 1, then counts up by the number of shards (see orderShard).
async function resetShard(db: Database, shard: number): Promise<void> {
    await db.$executeRaw`TRUNCATE chat_message, "order", courier, customer RESTART IDENTITY CASCADE`;
    // ALTER SEQUENCE takes no bind parameters. Both values are numbers from our own code, not input.
    await db.$executeRawUnsafe(`ALTER SEQUENCE order_id_seq INCREMENT BY ${shards.length} RESTART WITH ${shard + 1}`);
}

async function main(): Promise<void> {
    const counts = await Promise.all(shards.map((db) => db.customer.count()));
    if (process.argv.includes('--if-empty') && counts.some((count) => count > 0)) {
        console.log('Shards already have data; skipping seed');
        return;
    }

    await Promise.all(shards.map(resetShard));
    // Couriers are copied to every shard, customers and orders go to the customer's shard.
    await Promise.all(shards.map((db) => db.courier.createMany({ data: couriers })));
    await Promise.all(customers.map((customer) => customerShard(customer.id).customer.create({ data: customer })));
    await Promise.all(orders.map((order) => customerShard(order.customerId).order.create({ data: order })));

    console.log('Seeded 6 customers, 2 couriers on every shard, and orders 1-3 with chat messages');
}

main()
    .catch((error: unknown) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(disconnectShards);
