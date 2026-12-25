import type { CourierRepository } from '../courier/interface/courierRepository.js';
import type { CustomerRepository } from '../customer/interface/customerRepository.js';
import type { EventHub } from '../event/interface/eventHub.js';
import { NotFoundError, PermissionError, PreconditionError, resourceName } from '../shared/errors.js';
import type { OrderRepository } from './interface/orderRepository.js';
import type { OrderService } from './interface/orderService.js';
import { isLegalStatusTransition, type Order, type OrderStatus, type PlaceOrderInput } from './orderTypes.js';

export class OrderServiceImpl implements OrderService {
    constructor(
        private readonly orders: OrderRepository,
        private readonly customers: CustomerRepository,
        private readonly couriers: CourierRepository,
        private readonly hub: EventHub,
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

        const written = await this.orders.create({ ...input, courierId: courier.id });
        this.hub.publish(written.event);
        return written.order;
    }

    async updateStatus(orderId: number, courierId: number, status: OrderStatus): Promise<Order> {
        const order = await this.orders.findById(orderId);
        if (!order) {
            throw new NotFoundError('Order', orderId);
        }
        if (order.courierId !== courierId) {
            throw new PermissionError(
                'NOT_THE_ASSIGNED_COURIER',
                `Courier ${courierId} is not assigned to order ${order.id}`,
                { order: resourceName('Order', order.id) },
            );
        }
        if (!isLegalStatusTransition(order.status, status)) {
            throw new PreconditionError('INVALID_STATUS_TRANSITION', {
                type: 'INVALID_STATUS_TRANSITION',
                subject: resourceName('Order', order.id),
                description: `Order ${order.id} cannot move from ${order.status} to ${status}`,
            });
        }

        const written = await this.orders.updateStatus(orderId, status);
        this.hub.publish(written.event);
        return written.order;
    }
}
