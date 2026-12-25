export type ChatRole = 'CUSTOMER' | 'COURIER';

export type ChatParticipant = {
    orderId: number;
    role: ChatRole;
    participantId: number;
};

export type NewChatMessage = {
    orderId: number;
    role: ChatRole;
    senderId: number;
    text: string;
};

export type ChatMessage = NewChatMessage & {
    id: number;
    sentAt: Date;
};

export function parseChatRole(value: unknown): ChatRole | undefined {
    if (typeof value !== 'string') {
        return undefined;
    }
    const normalized = value.trim().toUpperCase();
    if (normalized === 'CUSTOMER' || normalized === 'COURIER') {
        return normalized;
    }
    return undefined;
}

export function chatPayload(message: ChatMessage): Record<string, unknown> {
    return {
        id: message.id,
        orderId: message.orderId,
        role: message.role,
        senderId: message.senderId,
        text: message.text,
        sentAt: message.sentAt.toISOString(),
    };
}
