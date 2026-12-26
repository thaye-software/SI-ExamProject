import type { Database } from '../../database/connection.js';
import type { Courier } from './courierTypes.js';
import type { CourierRepository } from './interface/courierRepository.js';

export class PrismaCourierRepository implements CourierRepository {
    constructor(private readonly db: Database) {}

    // Count orders per courier on this one database. Sort by count, then by id.
    // A tie goes to the lowest courier id.
    async findWithFewestOrders(): Promise<Courier | undefined> {
        const couriers = await this.db.courier.findMany({
            orderBy: { id: 'asc' },
            include: { _count: { select: { orders: true } } },
        });
        const chosen = couriers
            .map((courier: { id: number; name: string; _count: { orders: number } }) => ({
                id: courier.id,
                name: courier.name,
                orders: courier._count.orders,
            }))
            .sort(
                (left: { orders: number; id: number }, right: { orders: number; id: number }) =>
                    left.orders - right.orders || left.id - right.id,
            )[0];
        return chosen ? { id: chosen.id, name: chosen.name } : undefined;
    }
}
