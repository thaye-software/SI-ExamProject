import type { OrderRepository } from '../../src/order/interface/orderRepository.js';
import type { NewOrder, Order } from '../../src/order/orderTypes.js';

export const seedOrders: Order[] = [
    {
        id: 1,
        customerId: 1,
        courierId: 1,
        items: ['Margherita pizza', 'Tiramisu'],
        deliveryAddress: 'Jagtvej 69, 2200 København N',
        createdAt: new Date('2026-12-25T15:40:00.000Z'),
    },
    {
        id: 2,
        customerId: 5,
        courierId: 2,
        items: ['Pad thai'],
        deliveryAddress: 'Nørrebrogade 120, 2200 København N',
        createdAt: new Date('2026-12-25T15:15:00.000Z'),
    },
    {
        id: 3,
        customerId: 2,
        courierId: 1,
        items: ['Falafel wrap', 'Lemonade'],
        deliveryAddress: 'Istedgade 18, 1650 København V',
        createdAt: new Date('2026-12-25T14:30:00.000Z'),
    },
];

export class FakeOrderRepository implements OrderRepository {
    private nextId: number;

    constructor(private orders: Order[] = seedOrders.map((order) => ({ ...order, items: [...order.items] }))) {
        this.nextId = this.orders.reduce((max, order) => Math.max(max, order.id), 0) + 1;
    }

    async findById(id: number): Promise<Order | undefined> {
        const order = this.orders.find((entry) => entry.id === id);
        return order ? { ...order, items: [...order.items] } : undefined;
    }

    async create(order: NewOrder): Promise<Order> {
        const created: Order = {
            id: this.nextId,
            ...order,
            items: [...order.items],
            createdAt: new Date(),
        };
        this.nextId += 1;
        this.orders.push(created);
        return { ...created, items: [...created.items] };
    }

    countByCourier(courierId: number): number {
        return this.orders.filter((order) => order.courierId === courierId).length;
    }

    all(): Order[] {
        return this.orders.map((order) => ({ ...order, items: [...order.items] }));
    }
}
