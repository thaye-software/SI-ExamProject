import type { ChatMessage as ChatMessageRow, Prisma } from '../../database/generated/prisma/client.js';
import type { Database } from '../../database/connection.js';
import { toOrderEvent } from '../event/prismaEventRepository.js';
import { chatPayload, type ChatMessage, type NewChatMessage } from './chatTypes.js';
import type { ChatRepository, ChatWrite } from './interface/chatRepository.js';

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

    async save(message: NewChatMessage): Promise<ChatWrite> {
        return this.db.$transaction(async (tx) => {
            const row = await tx.chatMessage.create({ data: message });
            const saved = toChatMessage(row);
            const event = await tx.orderEvent.create({
                data: {
                    orderId: saved.orderId,
                    eventType: 'CHAT',
                    payload: chatPayload(saved) as Prisma.InputJsonValue,
                },
            });
            return { message: saved, event: toOrderEvent(event) };
        });
    }
}
