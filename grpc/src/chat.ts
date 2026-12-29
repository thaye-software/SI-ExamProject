import type { Metadata, ServerDuplexStream } from '@grpc/grpc-js';

import type { ChatMessage } from '../database/generated/prisma/client.js';
import { orderShard } from '../database/shards.js';
import { notFound, permissionDenied } from './errors.js';
import {
    type ChatMessage as ProtoChatMessage,
    type ChatRequest,
    type ChatResponse,
    ChatRole,
} from './generated/fooddelivery/v1/food_delivery.js';
import { InputCheck } from './input.js';

type OpenChat = {
    orderId: number;
    receive(message: ChatMessage): void;
};

// Every chat stream that is open right now.
const openChats = new Set<OpenChat>();

export async function chat(call: ServerDuplexStream<ChatRequest, ChatResponse>): Promise<void> {
    const { orderId, role, senderId } = readMetadata(call.metadata);
    const shard = orderShard(orderId);

    const order = await shard.order.findUnique({ where: { id: orderId } });
    if (!order) {
        throw notFound('Order', orderId);
    }

    // Only the customer and the courier on this order may join its chat.
    const [participantId, title] = role === 'CUSTOMER' ? [order.customerId, 'Customer'] : [order.courierId, 'Courier'];
    if (senderId !== participantId) {
        throw permissionDenied('NOT_A_CHAT_PARTICIPANT', `${title} ${senderId} is not part of order ${orderId}`, {
            order: `orders/${orderId}`,
            role,
        });
    }

    // Start listening before reading the history. Messages that arrive while we read wait in this list,
    // so none are lost and the client always gets the history first.
    const waiting: ChatMessage[] = [];
    let historySent = false;
    const send = (message: ChatMessage) => call.write({ payload: { $case: 'message', message: toProto(message) } });
    const openChat: OpenChat = {
        orderId,
        receive: (message) => (historySent ? send(message) : waiting.push(message)),
    };
    openChats.add(openChat);

    try {
        const history = await shard.chatMessage.findMany({
            where: { orderId },
            orderBy: [{ sentAt: 'asc' }, { id: 'asc' }],
        });
        call.write({ payload: { $case: 'history', history: { messages: history.map(toProto) } } });

        const lastHistoryId = history.at(-1)?.id ?? 0;
        waiting.filter((message) => message.id > lastHistoryId).forEach(send);
        historySent = true;

        // One round per message the client sends, until it ends its side of the stream or hangs up.
        // By default the loop would also close our side, and then the final status could not be sent.
        for await (const request of call.iterator({ destroyOnReturn: false }) as AsyncIterable<ChatRequest>) {
            const text = request.text.trim();
            const check = new InputCheck();
            check.text('text', text, 500);
            check.throwIfInvalid();

            const message = await shard.chatMessage.create({ data: { orderId, role, senderId, text } });

            // Everyone on the order gets the message, including the sender.
            for (const open of openChats) {
                if (open.orderId === orderId) {
                    open.receive(message);
                }
            }
        }
    } finally {
        openChats.delete(openChat);
    }
}

// The metadata belongs to the whole stream, so it says who is chatting about which order.
function readMetadata(metadata: Metadata): { orderId: number; role: 'CUSTOMER' | 'COURIER'; senderId: number } {
    const read = (key: string) => String(metadata.get(key)[0] ?? '').trim();
    const check = new InputCheck();

    const orderId = check.idFromText('metadata.order-id', read('order-id'));
    const senderId = check.idFromText('metadata.participant-id', read('participant-id'));

    const role = read('role').toUpperCase();
    if (role === '') {
        check.reject('metadata.role', 'is required');
    } else if (role !== 'CUSTOMER' && role !== 'COURIER') {
        check.reject('metadata.role', 'must be customer or courier');
    }

    check.throwIfInvalid();
    return { orderId, role: role as 'CUSTOMER' | 'COURIER', senderId };
}

// The database and the .proto file name the roles differently. The other fields are the same.
function toProto(message: ChatMessage): ProtoChatMessage {
    const role = message.role === 'CUSTOMER' ? ChatRole.CHAT_ROLE_CUSTOMER : ChatRole.CHAT_ROLE_COURIER;
    return { ...message, role };
}
