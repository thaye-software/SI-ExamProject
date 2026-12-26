import type { ChatMessage, ChatRole } from '../chat/chatTypes.js';
import type { Order } from '../order/orderTypes.js';
import {
    type FieldViolation,
    NotFoundError,
    PermissionError,
    PreconditionError,
    ValidationError,
} from './errors.js';

export const CONNECT_HINT = 'Connect with WebSocket to /ws.';

export type IncomingType = 'placeOrder' | 'joinChat' | 'chatMessage';

export type PlaceOrderMessage = {
    type: 'placeOrder';
    requestId?: unknown;
    customerId?: unknown;
    items?: unknown;
    deliveryAddress?: unknown;
};

export type JoinChatMessage = {
    type: 'joinChat';
    orderId?: unknown;
    role?: unknown;
    participantId?: unknown;
};

export type ChatMessageFrame = {
    type: 'chatMessage';
    text?: unknown;
};

export type IncomingMessage = PlaceOrderMessage | JoinChatMessage | ChatMessageFrame;

export type OrderJson = {
    id: number;
    customerId: number;
    courierId: number;
    items: string[];
    deliveryAddress: string;
    createdAt: string;
};

export type ChatMessageJson = {
    id: number;
    orderId: number;
    role: ChatRole;
    senderId: number;
    text: string;
    sentAt: string;
};

export type ErrorFrame = {
    type: 'error';
    requestId?: string;
    code: string;
    message: string;
    violations?: FieldViolation[];
};

const ROLE_FROM_INPUT = new Map<string, ChatRole>([
    ['customer', 'CUSTOMER'],
    ['courier', 'COURIER'],
]);

export function parseJsonFrame(raw: string): unknown {
    try {
        return JSON.parse(raw) as unknown;
    } catch {
        throw new ValidationError([{ field: 'message', description: 'must be JSON' }]);
    }
}

export function readType(value: unknown): string | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return undefined;
    }
    const type = (value as { type?: unknown }).type;
    return typeof type === 'string' ? type : undefined;
}

export function asIncoming(value: unknown): IncomingMessage | undefined {
    const type = readType(value);
    if (type !== 'placeOrder' && type !== 'joinChat' && type !== 'chatMessage') {
        return undefined;
    }
    return value as IncomingMessage;
}

export function parseRole(value: unknown): ChatRole | undefined {
    if (typeof value !== 'string') {
        return undefined;
    }
    return ROLE_FROM_INPUT.get(value.trim().toLowerCase());
}

export function requestIdOf(value: unknown): string | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return undefined;
    }
    const requestId = (value as { requestId?: unknown }).requestId;
    return typeof requestId === 'string' && requestId.length > 0 ? requestId : undefined;
}

export function toOrderJson(order: Order): OrderJson {
    return {
        id: order.id,
        customerId: order.customerId,
        courierId: order.courierId,
        items: order.items,
        deliveryAddress: order.deliveryAddress,
        createdAt: order.createdAt.toISOString(),
    };
}

export function toChatMessageJson(message: ChatMessage): ChatMessageJson {
    return {
        id: message.id,
        orderId: message.orderId,
        role: message.role,
        senderId: message.senderId,
        text: message.text,
        sentAt: message.sentAt.toISOString(),
    };
}

export function placeOrderResult(requestId: string, order: Order): {
    type: 'placeOrderResult';
    requestId: string;
    order: OrderJson;
} {
    return { type: 'placeOrderResult', requestId, order: toOrderJson(order) };
}

export function chatHistory(orderId: number, messages: ChatMessage[]): {
    type: 'chatHistory';
    orderId: number;
    messages: ChatMessageJson[];
} {
    return { type: 'chatHistory', orderId, messages: messages.map(toChatMessageJson) };
}

export function chatMessageFrame(message: ChatMessage): {
    type: 'chatMessage';
    message: ChatMessageJson;
} {
    return { type: 'chatMessage', message: toChatMessageJson(message) };
}

export function invalidJsonError(): ErrorFrame {
    return { type: 'error', code: 'INVALID_REQUEST', message: 'Message must be JSON' };
}

export function unknownTypeError(): ErrorFrame {
    return {
        type: 'error',
        code: 'INVALID_REQUEST',
        message: 'type must be placeOrder, joinChat or chatMessage',
    };
}

export function binaryFrameError(): ErrorFrame {
    return {
        type: 'error',
        code: 'INVALID_REQUEST',
        message: 'Binary frames are not accepted; send a JSON text frame',
    };
}

export function errorFrame(error: unknown, requestId?: string): ErrorFrame {
    if (error instanceof ValidationError) {
        const jsonOnly = error.violations.length === 1 && error.violations[0]?.field === 'message';
        return {
            type: 'error',
            ...(requestId ? { requestId } : {}),
            code: 'INVALID_REQUEST',
            message: jsonOnly ? 'Message must be JSON' : error.message,
            ...(jsonOnly ? {} : { violations: error.violations }),
        };
    }

    if (error instanceof NotFoundError) {
        return {
            type: 'error',
            ...(requestId ? { requestId } : {}),
            code: error.reason,
            message: error.message,
        };
    }

    if (error instanceof PermissionError || error instanceof PreconditionError) {
        return {
            type: 'error',
            ...(requestId ? { requestId } : {}),
            code: error.reason,
            message: error.message,
        };
    }

    return {
        type: 'error',
        ...(requestId ? { requestId } : {}),
        code: 'INTERNAL',
        message: 'Unexpected error.',
    };
}
