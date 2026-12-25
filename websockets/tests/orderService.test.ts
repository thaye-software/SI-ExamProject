import assert from 'node:assert/strict';
import { test } from 'node:test';

import { OrderServiceImpl } from '../src/order/orderServiceImpl.js';
import { NotFoundError, PreconditionError } from '../src/shared/errors.js';
import { FakeCourierRepository } from './fakes/fakeCourierRepository.js';
import { FakeCustomerRepository } from './fakes/fakeCustomerRepository.js';
import { FakeOrderRepository } from './fakes/fakeOrderRepository.js';

function service(options: { orders?: FakeOrderRepository; couriers?: FakeCourierRepository } = {}) {
    const orders = options.orders ?? new FakeOrderRepository();
    const couriers = options.couriers ?? new FakeCourierRepository(undefined, orders);
    return {
        orders,
        service: new OrderServiceImpl(orders, new FakeCustomerRepository(), couriers),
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
    const orders = new FakeOrderRepository([]);
    const { service: orderService } = service({
        orders,
        couriers: new FakeCourierRepository([], orders),
    });
    await assert.rejects(
        () => orderService.placeOrder({ customerId: 2, items: ['Miso soup'], deliveryAddress: 'Istedgade 18' }),
        (error: unknown) => error instanceof PreconditionError && error.reason === 'NO_COURIER_AVAILABLE',
    );
});

test('the courier with the fewest orders is assigned', async () => {
    const { service: orders } = service();
    const order = await orders.placeOrder({
        customerId: 2,
        items: ['Salmon nigiri', 'Miso soup'],
        deliveryAddress: 'Istedgade 18, 1650 København V',
    });
    assert.equal(order.courierId, 2);
    assert.equal(order.customerId, 2);
});

test('a tie goes to the lowest courier id', async () => {
    const orders = new FakeOrderRepository([
        {
            id: 1,
            customerId: 1,
            courierId: 1,
            items: ['Pad thai'],
            deliveryAddress: 'Nørrebrogade 120',
            createdAt: new Date(),
        },
        {
            id: 2,
            customerId: 2,
            courierId: 2,
            items: ['Miso soup'],
            deliveryAddress: 'Istedgade 18',
            createdAt: new Date(),
        },
    ]);
    const { service: orderService } = service({ orders, couriers: new FakeCourierRepository(undefined, orders) });
    const order = await orderService.placeOrder({
        customerId: 2,
        items: ['Salmon nigiri'],
        deliveryAddress: 'Istedgade 18',
    });
    assert.equal(order.courierId, 1);
});
