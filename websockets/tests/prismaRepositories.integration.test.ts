import 'dotenv/config';

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { connectDatabase, type Database } from '../database/connection.js';
import { PrismaChatRepository } from '../src/chat/prismaChatRepository.js';
import { PrismaCourierRepository } from '../src/courier/prismaCourierRepository.js';
import { PrismaCustomerRepository } from '../src/customer/prismaCustomerRepository.js';
import { PrismaOrderRepository } from '../src/order/prismaOrderRepository.js';

let db: Database;

before(() => {
    db = connectDatabase();
});

after(async () => {
    await db.$disconnect();
});

test('findById returns seeded customer 2', async () => {
    const customers = new PrismaCustomerRepository(db);
    const customer = await customers.findById(2);
    assert.equal(customer?.name, 'Lucas Nielsen');
});

test('findWithFewestOrders returns a courier', async () => {
    const couriers = new PrismaCourierRepository(db);
    const courier = await couriers.findWithFewestOrders();
    assert.equal(typeof courier?.id, 'number');
});

test('create order stores a delivery address that contains SQL as that exact text', async () => {
    const orders = new PrismaOrderRepository(db);
    const address = "Istedgade 18'; DROP TABLE \"order\"; --";
    const created = await orders.create({
        customerId: 2,
        courierId: 1,
        items: ['Salmon nigiri'],
        deliveryAddress: address,
    });
    const loaded = await orders.findById(created.id);
    assert.equal(loaded?.deliveryAddress, address);
});

test('save chat and findByOrder return the stored message', async () => {
    const chat = new PrismaChatRepository(db);
    const saved = await chat.save({
        orderId: 1,
        role: 'CUSTOMER',
        senderId: 1,
        text: 'Integration test chat line',
    });
    const history = await chat.findByOrder(1);
    assert.equal(history.some((message) => message.id === saved.id && message.text === 'Integration test chat line'), true);
});
