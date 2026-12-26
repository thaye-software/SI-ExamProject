import type { EventHub } from '../event/interface/eventHub.js';
import type { OrderRepository } from '../order/interface/orderRepository.js';
import { NotFoundError, PermissionError, resourceName } from '../shared/errors.js';
import type { ChatMessage, ChatParticipant } from './chatTypes.js';
import type { ChatRepository } from './interface/chatRepository.js';
import type { ChatService } from './interface/chatService.js';

export class ChatServiceImpl implements ChatService {
    constructor(
        private readonly messages: ChatRepository,
        private readonly orders: OrderRepository,
        private readonly hub: EventHub,
    ) {}

    async send(participant: ChatParticipant, text: string): Promise<ChatMessage> {
        await this.requireParticipant(participant);
        const written = await this.messages.save({
            orderId: participant.orderId,
            role: participant.role,
            senderId: participant.participantId,
            text,
        });
        this.hub.publish(written.event);
        return written.message;
    }

    async history(orderId: number): Promise<ChatMessage[]> {
        if (!(await this.orders.findById(orderId))) {
            throw new NotFoundError('Order', orderId);
        }
        return this.messages.findByOrder(orderId);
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
