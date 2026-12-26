import type { OrderRepository, OrderWrite } from '../../src/order/interface/orderRepository.js';
import { orderPayload, type NewOrder, type Order, type OrderStatus } from '../../src/order/orderTypes.js';
import type { FakeEventRepository } from './fakeEventRepository.js';

export const seedOrders: Order[] = [
    {
        id: 1,
        customerId: 1,
        courierId: 1,
        items: ['Margherita pizza', 'Tiramisu'],
        deliveryAddress: 'Jagtvej 69, 2200 København N',
        status: 'PICKED_UP',
        createdAt: new Date('2026-12-25T15:40:00.000Z'),
    },
    {
        id: 2,
        customerId: 5,
        courierId: 2,
        items: ['Pad thai'],
        deliveryAddress: 'Nørrebrogade 120, 2200 København N',
        status: 'PREPARING',
        createdAt: new Date('2026-12-25T15:15:00.000Z'),
    },
    {
        id: 3,
        customerId: 2,
        courierId: 1,
        items: ['Falafel wrap', 'Lemonade'],
        deliveryAddress: 'Istedgade 18, 1650 København V',
        status: 'DELIVERED',
        createdAt: new Date('2026-12-25T14:30:00.000Z'),
    },
];

export class FakeOrderRepository implements OrderRepository {
    private nextId: number;

    constructor(
        private readonly events: FakeEventRepository,
        private orders: Order[] = seedOrders.map((order) => ({ ...order, items: [...order.items] })),
    ) {
        this.nextId = this.orders.reduce((max, order) => Math.max(max, order.id), 0) + 1;
    }

    async findById(id: number): Promise<Order | undefined> {
        const order = this.orders.find((entry) => entry.id === id);
        return order ? { ...order, items: [...order.items] } : undefined;
    }

    async create(order: NewOrder): Promise<OrderWrite> {
        const created: Order = {
            id: this.nextId,
            ...order,
            items: [...order.items],
            status: 'PREPARING',
            createdAt: new Date(),
        };
        this.nextId += 1;
        this.orders.push(created);
        const event = await this.events.append({
            orderId: created.id,
            eventType: 'ORDER',
            payload: orderPayload(created),
        });
        return { order: { ...created, items: [...created.items] }, event };
    }

    async updateStatus(id: number, status: OrderStatus): Promise<OrderWrite> {
        const order = this.orders.find((entry) => entry.id === id);
        if (!order) {
            throw new Error(`Order ${id} does not exist`);
        }
        order.status = status;
        const event = await this.events.append({
            orderId: order.id,
            eventType: 'STATUS',
            payload: {
                orderId: order.id,
                status: order.status,
                courierId: order.courierId,
                changedAt: new Date().toISOString(),
            },
        });
        return { order: { ...order, items: [...order.items] }, event };
    }

    countByCourier(courierId: number): number {
        return this.orders.filter((order) => order.courierId === courierId).length;
    }

    all(): Order[] {
        return this.orders.map((order) => ({ ...order, items: [...order.items] }));
    }
}
