import type { OrderRepository } from '../order/interface/orderRepository.js';
import { NotFoundError, PermissionError, resourceName } from '../shared/errors.js';
import type { ChatListener, ChatMessage, ChatParticipant, ChatSession } from './chatTypes.js';
import type { ChatRepository } from './interface/chatRepository.js';
import type { ChatRoom } from './interface/chatRoom.js';
import type { ChatService } from './interface/chatService.js';

export class ChatServiceImpl implements ChatService {
    constructor(
        private readonly messages: ChatRepository,
        private readonly orders: OrderRepository,
        private readonly room: ChatRoom,
    ) {}

    async join(participant: ChatParticipant, listener: ChatListener): Promise<ChatSession> {
        await this.requireParticipant(participant);

        const leave = this.room.subscribe(participant.orderId, listener);
        try {
            return { participant, history: await this.messages.findByOrder(participant.orderId), leave };
        } catch (error) {
            leave();
            throw error;
        }
    }

    async send(participant: ChatParticipant, text: string): Promise<ChatMessage> {
        const message = await this.messages.save({
            orderId: participant.orderId,
            role: participant.role,
            senderId: participant.participantId,
            text,
        });
        this.room.publish(message);
        return message;
    }

    private async requireParticipant(participant: ChatParticipant): Promise<void> {
        const order = await this.orders.findById(participant.orderId);
        if (!order) {
            throw new NotFoundError('Order', participant.orderId);
        }

        const participantId = participant.role === 'CUSTOMER' ? order.customerId : order.courierId;
        if (participantId !== participant.participantId) {
            throw new PermissionError(
                'NOT_A_CHAT_PARTICIPANT',
                `${participant.role === 'CUSTOMER' ? 'Customer' : 'Courier'} ${participant.participantId} is not part of order ${order.id}`,
                { order: resourceName('Order', order.id), role: participant.role },
            );
        }
    }
}
