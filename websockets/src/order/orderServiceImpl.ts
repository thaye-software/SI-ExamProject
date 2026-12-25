import type { CourierRepository } from '../courier/interface/courierRepository.js';
import type { CustomerRepository } from '../customer/interface/customerRepository.js';
import { NotFoundError, PreconditionError } from '../shared/errors.js';
import type { OrderRepository } from './interface/orderRepository.js';
import type { OrderService } from './interface/orderService.js';
import type { Order, PlaceOrderInput } from './orderTypes.js';

export class OrderServiceImpl implements OrderService {
    constructor(
        private readonly orders: OrderRepository,
        private readonly customers: CustomerRepository,
        private readonly couriers: CourierRepository,
    ) {}

    async placeOrder(input: PlaceOrderInput): Promise<Order> {
        if (!(await this.customers.findById(input.customerId))) {
            throw new NotFoundError('Customer', input.customerId);
        }

        const courier = await this.couriers.findWithFewestOrders();
        if (!courier) {
            throw new PreconditionError('NO_COURIER_AVAILABLE', {
                type: 'NO_COURIER_AVAILABLE',
                subject: 'couriers',
                description: 'There are no couriers to deliver the order',
            });
        }

        return this.orders.create({ ...input, courierId: courier.id });
    }
}
