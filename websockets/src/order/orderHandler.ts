import { RequestValidator } from '../shared/validation.js';
import { placeOrderResult, type PlaceOrderMessage } from '../shared/messages.js';
import type { OrderService } from './interface/orderService.js';

const MAX_ITEMS = 20;

export function validatePlaceOrder(message: PlaceOrderMessage): {
    requestId: string;
    customerId: number;
    items: string[];
    deliveryAddress: string;
} {
    const validator = new RequestValidator().requestId(message.requestId).positiveId('customerId', message.customerId);

    if (!Array.isArray(message.items) || message.items.length === 0) {
        validator.add('items', 'must contain at least one item');
    } else if (message.items.length > MAX_ITEMS) {
        validator.add('items', `must contain at most ${MAX_ITEMS} items`);
    } else {
        message.items.forEach((item, index) => validator.text(`items[${index}]`, item, 100));
    }

    validator.text('deliveryAddress', message.deliveryAddress, 255);
    validator.throwIfInvalid();

    const items = (message.items as string[]).map((item) => item.trim());
    return {
        requestId: message.requestId as string,
        customerId: message.customerId as number,
        items,
        deliveryAddress: (message.deliveryAddress as string).trim(),
    };
}

export class OrderHandler {
    constructor(private readonly orders: OrderService) {}

    async placeOrder(message: PlaceOrderMessage): Promise<ReturnType<typeof placeOrderResult>> {
        const input = validatePlaceOrder(message);
        const order = await this.orders.placeOrder({
            customerId: input.customerId,
            items: input.items,
            deliveryAddress: input.deliveryAddress,
        });
        return placeOrderResult(input.requestId, order);
    }
}
