import type { WebSocket } from 'ws';

import { db } from '../database/connection.js';
import type { ChatMessage } from '../database/generated/prisma/client.js';
import type { Message } from './input.js';
import { ApiError, invalidRequest, send } from './replies.js';

type OpenChat = {
    orderId: number;
    role: 'CUSTOMER' | 'COURIER';
    senderId: number;
    receive(chatMessage: ChatMessage): void;
};

// Every socket that has joined a chat, and who is on it.
const openChats = new Map<WebSocket, OpenChat>();

// { "type": "joinChat", "orderId", "role", "participantId" }
export async function joinChat(socket: WebSocket, message: Message): Promise<void> {
    if (openChats.has(socket)) {
        throw invalidRequest([{ field: 'joinChat', description: 'this socket has already joined a chat' }]);
    }
    const orderId = message.id('orderId');
    const senderId = message.id('participantId');
    const role = message.role('role');
    message.throwIfInvalid();

    const order = await db.order.findUnique({ where: { id: orderId } });
    if (!order) {
        throw new ApiError('ORDER_NOT_FOUND', `Order ${orderId} does not exist`);
    }

    // Only the customer and the courier on this order may join its chat.
    const [participantId, title] = role === 'CUSTOMER' ? [order.customerId, 'Customer'] : [order.courierId, 'Courier'];
    if (senderId !== participantId) {
        throw new ApiError('NOT_A_CHAT_PARTICIPANT', `${title} ${senderId} is not part of order ${orderId}`);
    }

    // Start listening before reading the history. Messages that arrive while we read wait in this list,
    // so none are lost and the client always gets the history first.
    const waiting: ChatMessage[] = [];
    let historySent = false;
    const deliver = (chatMessage: ChatMessage) => send(socket, { type: 'chatMessage', message: chatMessage });
    openChats.set(socket, {
        orderId,
        role,
        senderId,
        receive: (chatMessage) => (historySent ? deliver(chatMessage) : waiting.push(chatMessage)),
    });

    try {
        const messages = await db.chatMessage.findMany({
            where: { orderId },
            orderBy: [{ sentAt: 'asc' }, { id: 'asc' }],
        });
        send(socket, { type: 'chatHistory', orderId, messages });

        const lastHistoryId = messages.at(-1)?.id ?? 0;
        waiting.filter((chatMessage) => chatMessage.id > lastHistoryId).forEach(deliver);
        historySent = true;
    } catch (error) {
        leaveChat(socket); // The join failed, so the client may try again.
        throw error;
    }
}

// { "type": "chatMessage", "text" }
export async function sendChatMessage(socket: WebSocket, message: Message): Promise<void> {
    // The sender is whoever joined on this socket, so nobody can write in someone else's name.
    const chat = openChats.get(socket);
    if (!chat) {
        throw invalidRequest([{ field: 'chatMessage', description: 'joinChat must be sent first' }]);
    }
    const { orderId, role, senderId } = chat;
    const text = message.text('text', 500);
    message.throwIfInvalid();

    const chatMessage = await db.chatMessage.create({ data: { orderId, role, senderId, text } });

    // Everyone on the order gets the message, including the sender.
    for (const open of openChats.values()) {
        if (open.orderId === orderId) {
            open.receive(chatMessage);
        }
    }
}

export function leaveChat(socket: WebSocket): void {
    openChats.delete(socket);
}
