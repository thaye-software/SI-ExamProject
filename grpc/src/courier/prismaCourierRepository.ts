import type { Database } from '../../database/connection.js';
import type { Courier } from './courierTypes.js';
import type { CourierRepository } from './interface/courierRepository.js';

export class PrismaCourierRepository implements CourierRepository {
    constructor(private readonly db: Database) {}

    async findWithFewestOrders(): Promise<Courier | undefined> {
        const row = await this.db.courier.findFirst({ orderBy: [{ orders: { _count: 'asc' } }, { id: 'asc' }] });
        return row ? { id: row.id, name: row.name } : undefined;
    }
}
