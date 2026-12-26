export type OrderStatus = 'PREPARING' | 'PICKED_UP' | 'DELIVERED';

export type PlaceOrderInput = {
    customerId: number;
    items: string[];
    deliveryAddress: string;
};

export type NewOrder = PlaceOrderInput & {
    courierId: number;
};

export type Order = NewOrder & {
    id: number;
    status: OrderStatus;
    createdAt: Date;
};

export const ORDER_STATUSES: OrderStatus[] = ['PREPARING', 'PICKED_UP', 'DELIVERED'];

export function parseOrderStatus(value: unknown): OrderStatus | undefined {
    if (typeof value !== 'string') {
        return undefined;
    }
    const normalized = value.trim().toUpperCase();
    return ORDER_STATUSES.find((status) => status === normalized);
}

export function isLegalStatusTransition(from: OrderStatus, to: OrderStatus): boolean {
    return (
        (from === 'PREPARING' && to === 'PICKED_UP') ||
        (from === 'PICKED_UP' && to === 'DELIVERED')
    );
}

export function orderPayload(order: Order): Record<string, unknown> {
    return {
        id: order.id,
        customerId: order.customerId,
        courierId: order.courierId,
        items: order.items,
        deliveryAddress: order.deliveryAddress,
        status: order.status,
        createdAt: order.createdAt.toISOString(),
    };
}
