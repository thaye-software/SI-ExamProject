import type { ChatListener, ChatMessage, ChatParticipant, ChatSession } from '../chatTypes.js';

export interface ChatService {
    join(participant: ChatParticipant, listener: ChatListener): Promise<ChatSession>;
    send(participant: ChatParticipant, text: string): Promise<ChatMessage>;
}
