import type { Database } from '../../database/connection.js';
import type { Customer } from './customerTypes.js';
import type { CustomerRepository } from './interface/customerRepository.js';

export class PrismaCustomerRepository implements CustomerRepository {
    constructor(private readonly db: Database) {}

    async findById(id: number): Promise<Customer | undefined> {
        const row = await this.db.customer.findUnique({ where: { id } });
        return row ? { id: row.id, name: row.name } : undefined;
    }
}
