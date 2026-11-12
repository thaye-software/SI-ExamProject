import type { NewOrder, Order } from '../orderTypes.js';

export interface OrderRepository {
    findById(id: number): Promise<Order | undefined>;
    create(order: NewOrder): Promise<Order>;
}
