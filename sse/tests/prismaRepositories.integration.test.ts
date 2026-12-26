import 'dotenv/config';

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { connectDatabase, type Database } from '../database/connection.js';
import { PrismaChatRepository } from '../src/chat/prismaChatRepository.js';
import { PrismaCourierRepository } from '../src/courier/prismaCourierRepository.js';
import { PrismaCustomerRepository } from '../src/customer/prismaCustomerRepository.js';
import { PrismaEventRepository } from '../src/event/prismaEventRepository.js';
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
    const loaded = await orders.findById(created.order.id);
    assert.equal(loaded?.deliveryAddress, address);
    assert.equal(created.event.eventType, 'ORDER');
    assert.equal(created.event.orderId, created.order.id);
});

test('updateStatus, save chat, append, findAfter and latestId', async () => {
    const orders = new PrismaOrderRepository(db);
    const chat = new PrismaChatRepository(db);
    const events = new PrismaEventRepository(db);

    const created = await orders.create({
        customerId: 2,
        courierId: 1,
        items: ['Miso soup'],
        deliveryAddress: 'Istedgade 18',
    });
    const updated = await orders.updateStatus(created.order.id, 'PICKED_UP');
    assert.equal(updated.order.status, 'PICKED_UP');
    assert.equal(updated.event.eventType, 'STATUS');

    const saved = await chat.save({
        orderId: created.order.id,
        role: 'CUSTOMER',
        senderId: 2,
        text: 'Integration test chat line',
    });
    const history = await chat.findByOrder(created.order.id);
    assert.equal(history.some((message) => message.id === saved.message.id), true);

    const latest = await events.latestId(created.order.id);
    assert.equal(latest, saved.event.id);
    const afterOrder = await events.findAfter(created.order.id, created.event.id);
    assert.equal(afterOrder.some((event) => event.id === updated.event.id), true);
    assert.equal(afterOrder.some((event) => event.id === saved.event.id), true);
});
