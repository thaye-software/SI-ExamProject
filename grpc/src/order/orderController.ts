import type {
    OrderServiceServer,
    PlaceOrderRequest,
    PlaceOrderResponse,
} from '../generated/fooddelivery/v1/food_delivery.js';
import { unary } from '../shared/grpcHandlers.js';
import { RequestValidator } from '../shared/validation.js';
import type { OrderService } from './interface/orderService.js';

const MAX_ITEMS = 20;

function validatePlaceOrder(request: PlaceOrderRequest): void {
    const validator = new RequestValidator()
        .positiveId('customer_id', request.customerId)
        .text('delivery_address', request.deliveryAddress, 255);

    if (request.items.length === 0) {
        validator.add('items', 'must contain at least one item');
    } else if (request.items.length > MAX_ITEMS) {
        validator.add('items', `must contain at most ${MAX_ITEMS} items`);
    }
    request.items.forEach((item, index) => validator.text(`items[${index}]`, item, 100));

    validator.throwIfInvalid();
}

export class OrderController {
    constructor(private readonly orders: OrderService) {}

    readonly handlers: OrderServiceServer = {
        placeOrder: unary(async (request: PlaceOrderRequest): Promise<PlaceOrderResponse> => {
            validatePlaceOrder(request);

            const order = await this.orders.placeOrder({
                customerId: request.customerId,
                items: request.items.map((item) => item.trim()),
                deliveryAddress: request.deliveryAddress.trim(),
            });
            return { order };
        }),
    };
}
