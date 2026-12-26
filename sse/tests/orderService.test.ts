import assert from 'node:assert/strict';
import { test } from 'node:test';

import { InMemoryEventHub } from '../src/event/inMemoryEventHub.js';
import { OrderServiceImpl } from '../src/order/orderServiceImpl.js';
import { NotFoundError, PermissionError, PreconditionError } from '../src/shared/errors.js';
import { FakeCourierRepository } from './fakes/fakeCourierRepository.js';
import { FakeCustomerRepository } from './fakes/fakeCustomerRepository.js';
import { FakeEventRepository } from './fakes/fakeEventRepository.js';
import { FakeOrderRepository } from './fakes/fakeOrderRepository.js';

function service(options: { orders?: FakeOrderRepository; couriers?: FakeCourierRepository; events?: FakeEventRepository } = {}) {
    const events = options.events ?? new FakeEventRepository();
    const orders = options.orders ?? new FakeOrderRepository(events);
    const couriers = options.couriers ?? new FakeCourierRepository(undefined, orders);
    return {
        orders,
        events,
        service: new OrderServiceImpl(orders, new FakeCustomerRepository(), couriers, new InMemoryEventHub()),
    };
}

test('missing customer is CUSTOMER_NOT_FOUND and no order is written', async () => {
    const { service: orders, orders: repository } = service();
    await assert.rejects(
        () => orders.placeOrder({ customerId: 999999, items: ['Miso soup'], deliveryAddress: 'Istedgade 18' }),
        (error: unknown) => error instanceof NotFoundError && error.reason === 'CUSTOMER_NOT_FOUND',
    );
    assert.equal(repository.all().length, 3);
});

test('no courier is NO_COURIER_AVAILABLE', async () => {
    const events = new FakeEventRepository();
    const orders = new FakeOrderRepository(events, []);
    const { service: orderService } = service({
        events,
        orders,
        couriers: new FakeCourierRepository([], orders),
    });
    await assert.rejects(
        () => orderService.placeOrder({ customerId: 2, items: ['Miso soup'], deliveryAddress: 'Istedgade 18' }),
        (error: unknown) => error instanceof PreconditionError && error.reason === 'NO_COURIER_AVAILABLE',
    );
});

test('the courier with the fewest orders is assigned and status is PREPARING', async () => {
    const { service: orders } = service();
    const order = await orders.placeOrder({
        customerId: 2,
        items: ['Salmon nigiri', 'Miso soup'],
        deliveryAddress: 'Istedgade 18, 1650 København V',
    });
    assert.equal(order.courierId, 2);
    assert.equal(order.customerId, 2);
    assert.equal(order.status, 'PREPARING');
});

test('a tie goes to the lowest courier id', async () => {
    const events = new FakeEventRepository();
    const orders = new FakeOrderRepository(events, [
        {
            id: 1,
            customerId: 1,
            courierId: 1,
            items: ['Pad thai'],
            deliveryAddress: 'Nørrebrogade 120',
            status: 'PREPARING',
            createdAt: new Date(),
        },
        {
            id: 2,
            customerId: 2,
            courierId: 2,
            items: ['Miso soup'],
            deliveryAddress: 'Istedgade 18',
            status: 'PREPARING',
            createdAt: new Date(),
        },
    ]);
    const { service: orderService } = service({ events, orders, couriers: new FakeCourierRepository(undefined, orders) });
    const order = await orderService.placeOrder({
        customerId: 2,
        items: ['Salmon nigiri'],
        deliveryAddress: 'Istedgade 18',
    });
    assert.equal(order.courierId, 1);
});

test('only the assigned courier can update status', async () => {
    const { service: orders } = service();
    await assert.rejects(
        () => orders.updateStatus(1, 2, 'DELIVERED'),
        (error: unknown) => error instanceof PermissionError && error.reason === 'NOT_THE_ASSIGNED_COURIER',
    );
});

test('legal transitions move PREPARING to PICKED_UP to DELIVERED', async () => {
    const { service: orders } = service();
    const pickedUp = await orders.updateStatus(2, 2, 'PICKED_UP');
    assert.equal(pickedUp.status, 'PICKED_UP');
    const delivered = await orders.updateStatus(2, 2, 'DELIVERED');
    assert.equal(delivered.status, 'DELIVERED');
});

test('stay, skip and backward status writes are INVALID_STATUS_TRANSITION', async () => {
    const { service: orders } = service();
    await assert.rejects(
        () => orders.updateStatus(1, 1, 'PICKED_UP'),
        (error: unknown) => error instanceof PreconditionError && error.reason === 'INVALID_STATUS_TRANSITION',
    );
    await assert.rejects(
        () => orders.updateStatus(2, 2, 'DELIVERED'),
        (error: unknown) => error instanceof PreconditionError && error.reason === 'INVALID_STATUS_TRANSITION',
    );
    await assert.rejects(
        () => orders.updateStatus(1, 1, 'PREPARING'),
        (error: unknown) => error instanceof PreconditionError && error.reason === 'INVALID_STATUS_TRANSITION',
    );
});
