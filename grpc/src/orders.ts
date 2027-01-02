import { status } from '@grpc/grpc-js';

import { customerShard, shards } from '../database/shards.js';
import { RpcError } from './errors.js';
import type { PlaceOrderRequest, PlaceOrderResponse } from './generated/fooddelivery/v1/food_delivery.js';
import { InputCheck } from './input.js';

const MAX_ITEMS = 20;

export async function placeOrder(request: PlaceOrderRequest): Promise<PlaceOrderResponse> {
    const customerId = request.customerId;
    const deliveryAddress = request.deliveryAddress.trim();
    const items = request.items.map((item) => item.trim());

    const check = new InputCheck();
    check.id('customer_id', customerId);
    check.text('delivery_address', deliveryAddress, 255);
    if (items.length === 0) {
        check.reject('items', 'must contain at least one item');
    }
    if (items.length > MAX_ITEMS) {
        check.reject('items', `must contain at most ${MAX_ITEMS} items`);
    }
    items.forEach((item, index) => check.text(`items[${index}]`, item, 100));
    check.throwIfInvalid();

    const shard = customerShard(customerId);
    const customer = await shard.customer.findUnique({ where: { id: customerId } });
    if (!customer) {
        throw new RpcError(status.NOT_FOUND, `Customer ${customerId} does not exist`);
    }

    const courierId = await courierWithFewestOrders();
    if (courierId === undefined) {
        throw new RpcError(status.FAILED_PRECONDITION, 'There are no couriers to deliver the order');
    }

    // The order is saved on its customer's shard. That shard's id sequence gives it an id that
    // orderShard() leads back to the same shard, which is how Chat finds it.
    const order = await shard.order.create({ data: { customerId, courierId, items, deliveryAddress } });
    return { order };
}

// Every shard has a copy of every courier, but only its own orders. So each shard returns the same
// couriers in the same order, and adding up their counts gives each courier's total.
async function courierWithFewestOrders(): Promise<number | undefined> {
    const couriersPerShard = await Promise.all(
        shards.map((shard) =>
            shard.courier.findMany({ orderBy: { id: 'asc' }, include: { _count: { select: { orders: true } } } }),
        ),
    );
    const totals = couriersPerShard[0].map((courier, index) => ({
        id: courier.id,
        orders: couriersPerShard.reduce((sum, couriers) => sum + couriers[index]._count.orders, 0),
    }));
    // sort is stable, so a tie goes to the lowest id.
    return totals.sort((a, b) => a.orders - b.orders)[0]?.id;
}
