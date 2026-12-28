export type OrderEventType = 'ORDER' | 'STATUS' | 'CHAT';

export type OrderEvent = {
    id: number;
    orderId: number;
    eventType: OrderEventType;
    payload: Record<string, unknown>;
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
