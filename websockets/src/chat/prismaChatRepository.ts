import type { ChatMessage as ChatMessageRow } from '../../database/generated/prisma/client.js';
import type { Database } from '../../database/connection.js';
import type { ChatMessage, NewChatMessage } from './chatTypes.js';
import type { ChatRepository } from './interface/chatRepository.js';

function toChatMessage(row: ChatMessageRow): ChatMessage {
    return {
        id: row.id,
        orderId: row.orderId,
        role: row.role,
        senderId: row.senderId,
        text: row.text,
        sentAt: row.sentAt,
    };
}

export class PrismaChatRepository implements ChatRepository {
    constructor(private readonly db: Database) {}

    async findByOrder(orderId: number): Promise<ChatMessage[]> {
        const rows = await this.db.chatMessage.findMany({
            where: { orderId },
            orderBy: [{ sentAt: 'asc' }, { id: 'asc' }],
        });
        return rows.map(toChatMessage);
    }

    async save(message: NewChatMessage): Promise<ChatMessage> {
        return toChatMessage(await this.db.chatMessage.create({ data: message }));
    }
}
