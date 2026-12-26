import type { OrderEvent } from '../../event/eventTypes.js';
import type { ChatMessage, NewChatMessage } from '../chatTypes.js';

export type ChatWrite = {
    message: ChatMessage;
    event: OrderEvent;
};

export interface ChatRepository {
    findByOrder(orderId: number): Promise<ChatMessage[]>;
    save(message: NewChatMessage): Promise<ChatWrite>;
}
