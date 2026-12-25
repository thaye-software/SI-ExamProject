import { ValidationError } from '../shared/errors.js';
import { chatHistory, chatMessageFrame, parseRole, type ChatMessageFrame, type JoinChatMessage } from '../shared/messages.js';
import { RequestValidator } from '../shared/validation.js';
import type { ChatMessage, ChatParticipant, ChatSession } from './chatTypes.js';
import type { ChatService } from './interface/chatService.js';

export type ChatConnection = {
    session: ChatSession | undefined;
    joining: boolean;
    historySent: boolean;
    pending: ChatMessage[];
    send(payload: unknown): void;
};

export function validateJoin(message: JoinChatMessage): ChatParticipant {
    const validator = new RequestValidator()
        .positiveId('orderId', message.orderId)
        .positiveId('participantId', message.participantId);
    const role = parseRole(message.role);
    if (!role) {
        validator.add('role', typeof message.role === 'string' && message.role.trim() !== '' ? 'must be customer or courier' : 'is required');
    }
    validator.throwIfInvalid();
    return {
        orderId: message.orderId as number,
        role: role!,
        participantId: message.participantId as number,
    };
}

export class ChatHandler {
    constructor(private readonly chat: ChatService) {}

    async join(connection: ChatConnection, message: JoinChatMessage): Promise<void> {
        if (connection.session || connection.joining) {
            throw new ValidationError([{ field: 'joinChat', description: 'this socket has already joined a chat' }]);
        }

        const participant = validateJoin(message);
        connection.joining = true;
        connection.historySent = false;
        connection.pending = [];

        try {
            const session = await this.chat.join(participant, (published) => this.deliver(connection, published));
            connection.session = session;
            connection.send(chatHistory(participant.orderId, session.history));
            connection.historySent = true;

            const lastHistoryId = session.history.at(-1)?.id ?? 0;
            connection.pending
                .filter((published) => published.id > lastHistoryId)
                .forEach((published) => this.deliver(connection, published));
            connection.pending = [];
        } catch (error) {
            connection.session?.leave();
            connection.session = undefined;
            throw error;
        } finally {
            connection.joining = false;
        }
    }

    async send(connection: ChatConnection, message: ChatMessageFrame): Promise<void> {
        if (!connection.session) {
            throw new ValidationError([{ field: 'chatMessage', description: 'joinChat must be sent first' }]);
        }

        new RequestValidator().text('text', message.text, 500).throwIfInvalid();
        await this.chat.send(connection.session.participant, (message.text as string).trim());
    }

    leave(connection: ChatConnection): void {
        connection.session?.leave();
        connection.session = undefined;
        connection.joining = false;
        connection.historySent = false;
        connection.pending = [];
    }

    private deliver(connection: ChatConnection, message: ChatMessage): void {
        if (!connection.historySent) {
            connection.pending.push(message);
            return;
        }
        connection.send(chatMessageFrame(message));
    }
}
