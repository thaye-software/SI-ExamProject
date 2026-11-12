import type { Customer } from '../customerTypes.js';

export interface CustomerRepository {
    findById(id: number): Promise<Customer | undefined>;
}
