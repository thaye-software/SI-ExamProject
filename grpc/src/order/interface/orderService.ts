import type { Order, PlaceOrderInput } from '../orderTypes.js';

export interface OrderService {
    placeOrder(input: PlaceOrderInput): Promise<Order>;
}
