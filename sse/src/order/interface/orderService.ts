import type { Order, OrderStatus, PlaceOrderInput } from '../orderTypes.js';

export interface OrderService {
    placeOrder(input: PlaceOrderInput): Promise<Order>;
    updateStatus(orderId: number, courierId: number, status: OrderStatus): Promise<Order>;
}
