import type { Order as OrderRow } from '../../database/generated/prisma/client.js';
import type { Database } from '../../database/connection.js';
import type { OrderRepository } from './interface/orderRepository.js';
import type { NewOrder, Order } from './orderTypes.js';

function toOrder(row: OrderRow): Order {
    return {
        id: row.id,
        customerId: row.customerId,
        courierId: row.courierId,
        items: row.items,
        deliveryAddress: row.deliveryAddress,
        createdAt: row.createdAt,
    };
}

export class PrismaOrderRepository implements OrderRepository {
    constructor(private readonly db: Database) {}

    async findById(id: number): Promise<Order | undefined> {
        const row = await this.db.order.findUnique({ where: { id } });
        return row ? toOrder(row) : undefined;
    }

    async create(order: NewOrder): Promise<Order> {
        return toOrder(await this.db.order.create({ data: order }));
    }
}
