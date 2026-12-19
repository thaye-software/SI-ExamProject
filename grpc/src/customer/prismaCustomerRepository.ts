import type { ShardRouter } from '../../database/shards.js';
import type { Customer } from './customerTypes.js';
import type { CustomerRepository } from './interface/customerRepository.js';

export class PrismaCustomerRepository implements CustomerRepository {
    constructor(private readonly shards: ShardRouter) {}

    async findById(id: number): Promise<Customer | undefined> {
        const row = await this.shards.forCustomer(id).customer.findUnique({ where: { id } });
        return row ? { id: row.id, name: row.name } : undefined;
    }
}
