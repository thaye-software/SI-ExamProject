export type OrderEventType = 'ORDER' | 'STATUS' | 'CHAT';

export type NewOrderEvent = {
    orderId: number;
    eventType: OrderEventType;
    payload: Record<string, unknown>;
};

export type OrderEvent = NewOrderEvent & {
    id: number;
    createdAt: Date;
};

export type EventListener = (event: OrderEvent) => void;

export function sseEventName(eventType: OrderEventType): 'order' | 'status' | 'chat' {
    if (eventType === 'ORDER') {
        return 'order';
    }
    if (eventType === 'STATUS') {
        return 'status';
    }
    return 'chat';
}
