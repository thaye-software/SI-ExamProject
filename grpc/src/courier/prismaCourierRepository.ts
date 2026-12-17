import type { ShardRouter } from '../../database/shards.js';
import type { Courier } from './courierTypes.js';
import type { CourierRepository } from './interface/courierRepository.js';

export class PrismaCourierRepository implements CourierRepository {
    constructor(private readonly shards: ShardRouter) {}

    // Every shard has a copy of every courier, so each shard returns the same
    // couriers in the same order, each with its order count on that shard.
    // Adding the counts up gives each courier's total.
    async findWithFewestOrders(): Promise<Courier | undefined> {
        const perShard = await Promise.all(
            this.shards.all.map((db) =>
                db.courier.findMany({ orderBy: { id: 'asc' }, include: { _count: { select: { orders: true } } } }),
            ),
        );
        const couriers = perShard[0].map((courier, index) => ({
            id: courier.id,
            name: courier.name,
            orders: perShard.reduce((sum, shard) => sum + shard[index]._count.orders, 0),
        }));
        // sort is stable, so a tie goes to the lowest id.
        return couriers.sort((a, b) => a.orders - b.orders)[0];
    }
}
