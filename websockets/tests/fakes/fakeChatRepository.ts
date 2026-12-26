import type { ChatMessage, NewChatMessage } from '../../src/chat/chatTypes.js';
import type { ChatRepository } from '../../src/chat/interface/chatRepository.js';

export const seedChatMessages: ChatMessage[] = [
    {
        id: 1,
        orderId: 1,
        role: 'COURIER',
        senderId: 1,
        text: 'Picked up your order, about 10 minutes away.',
        sentAt: new Date('2026-12-25T15:52:00.000Z'),
    },
    {
        id: 2,
        orderId: 1,
        role: 'CUSTOMER',
        senderId: 1,
        text: 'Great, the door code is 1234.',
        sentAt: new Date('2026-12-25T15:53:00.000Z'),
    },
    {
        id: 3,
        orderId: 2,
        role: 'CUSTOMER',
        senderId: 5,
        text: 'Please ring twice.',
        sentAt: new Date('2026-12-25T15:20:00.000Z'),
    },
    {
        id: 4,
        orderId: 3,
        role: 'COURIER',
        senderId: 1,
        text: 'Outside now.',
        sentAt: new Date('2026-12-25T14:50:00.000Z'),
    },
];

export class FakeChatRepository implements ChatRepository {
    private nextId: number;

    constructor(private messages: ChatMessage[] = seedChatMessages.map((message) => ({ ...message }))) {
        this.nextId = this.messages.reduce((max, message) => Math.max(max, message.id), 0) + 1;
    }

    async findByOrder(orderId: number): Promise<ChatMessage[]> {
        return this.messages
            .filter((message) => message.orderId === orderId)
            .sort((left, right) => left.sentAt.getTime() - right.sentAt.getTime() || left.id - right.id)
            .map((message) => ({ ...message }));
    }

    async save(message: NewChatMessage): Promise<ChatMessage> {
        const saved: ChatMessage = {
            id: this.nextId,
            ...message,
            sentAt: new Date(),
        };
        this.nextId += 1;
        this.messages.push(saved);
        return { ...saved };
    }

    all(): ChatMessage[] {
        return this.messages.map((message) => ({ ...message }));
    }
}
