import type { ChatMessage as ChatMessageRow } from '../../database/generated/prisma/client.js';
import type { ShardRouter } from '../../database/shards.js';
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
    constructor(private readonly shards: ShardRouter) {}

    async findByOrder(orderId: number): Promise<ChatMessage[]> {
        const rows = await this.shards.forOrder(orderId).chatMessage.findMany({ where: { orderId }, orderBy: [{ sentAt: 'asc' }, { id: 'asc' }] });
        return rows.map(toChatMessage);
    }

    async save(message: NewChatMessage): Promise<ChatMessage> {
        return toChatMessage(await this.shards.forOrder(message.orderId).chatMessage.create({ data: message }));
    }
}
