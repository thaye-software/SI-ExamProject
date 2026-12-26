import type { ChatMessage, ChatParticipant } from '../chatTypes.js';

export interface ChatService {
    send(participant: ChatParticipant, text: string): Promise<ChatMessage>;
    history(orderId: number): Promise<ChatMessage[]>;
}
