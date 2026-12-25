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

export type ChatListener = (message: ChatMessage) => void;

export type ChatSession = {
    participant: ChatParticipant;
    history: ChatMessage[];
    leave(): void;
};
