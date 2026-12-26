import type { OrderEvent } from '../../event/eventTypes.js';
import type { NewOrder, Order, OrderStatus } from '../orderTypes.js';

export type OrderWrite = {
    order: Order;
    event: OrderEvent;
};

export interface OrderRepository {
    findById(id: number): Promise<Order | undefined>;
    create(order: NewOrder): Promise<OrderWrite>;
    updateStatus(id: number, status: OrderStatus): Promise<OrderWrite>;
}
