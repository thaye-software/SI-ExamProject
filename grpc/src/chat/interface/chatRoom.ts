import type { ChatListener, ChatMessage } from '../chatTypes.js';

export interface ChatRoom {
    publish(message: ChatMessage): void;
    subscribe(orderId: number, listener: ChatListener): () => void;
}
