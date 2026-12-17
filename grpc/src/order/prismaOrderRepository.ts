import type { Order as OrderRow } from '../../database/generated/prisma/client.js';
import type { ShardRouter } from '../../database/shards.js';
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
    constructor(private readonly shards: ShardRouter) {}

    async findById(id: number): Promise<Order | undefined> {
        const row = await this.shards.forOrder(id).order.findUnique({ where: { id } });
        return row ? toOrder(row) : undefined;
    }

    // The order goes to its customer's shard, whose id sequence gives it an id
    // that findById routes back to the same shard.
    async create(order: NewOrder): Promise<Order> {
        return toOrder(await this.shards.forCustomer(order.customerId).order.create({ data: order }));
    }
}
