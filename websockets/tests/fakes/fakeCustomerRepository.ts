import type { Customer } from '../../src/customer/customerTypes.js';
import type { CustomerRepository } from '../../src/customer/interface/customerRepository.js';

export const seedCustomers: Customer[] = [
    { id: 1, name: 'Emma Jensen' },
    { id: 2, name: 'Lucas Nielsen' },
    { id: 3, name: 'Ida Christensen' },
    { id: 4, name: 'Noah Andersen' },
    { id: 5, name: 'Clara Sørensen' },
    { id: 6, name: 'William Rasmussen' },
];

export class FakeCustomerRepository implements CustomerRepository {
    constructor(private readonly customers: Customer[] = seedCustomers.map((customer) => ({ ...customer }))) {}

    async findById(id: number): Promise<Customer | undefined> {
        const customer = this.customers.find((entry) => entry.id === id);
        return customer ? { ...customer } : undefined;
    }
}
