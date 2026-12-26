import type { ChatMessage, NewChatMessage } from '../chatTypes.js';

export interface ChatRepository {
    findByOrder(orderId: number): Promise<ChatMessage[]>;
    save(message: NewChatMessage): Promise<ChatMessage>;
}
