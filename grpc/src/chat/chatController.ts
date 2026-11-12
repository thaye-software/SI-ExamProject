import type { ServerDuplexStream } from '@grpc/grpc-js';

import {
    ChatRole as ProtoChatRole,
    type ChatMessage as ProtoChatMessage,
    type ChatRequest,
    type ChatResponse,
    type ChatServiceServer,
    type JoinChat,
} from '../generated/fooddelivery/v1/food_delivery.js';
import { PreconditionError, ValidationError } from '../shared/errors.js';
import { toGrpcError } from '../shared/grpcErrors.js';
import { RequestValidator } from '../shared/validation.js';
import type { ChatMessage, ChatParticipant, ChatRole, ChatSession } from './chatTypes.js';
import type { ChatService } from './interface/chatService.js';

const ROLE_TO_PROTO: Record<ChatRole, ProtoChatRole> = {
    CUSTOMER: ProtoChatRole.CHAT_ROLE_CUSTOMER,
    COURIER: ProtoChatRole.CHAT_ROLE_COURIER,
};

const PROTO_TO_ROLE = new Map<ProtoChatRole, ChatRole>([
    [ProtoChatRole.CHAT_ROLE_CUSTOMER, 'CUSTOMER'],
    [ProtoChatRole.CHAT_ROLE_COURIER, 'COURIER'],
]);

function toProtoMessage(message: ChatMessage): ProtoChatMessage {
    return { ...message, role: ROLE_TO_PROTO[message.role] };
}

function toParticipant(join: JoinChat): ChatParticipant {
    const role = PROTO_TO_ROLE.get(join.role);
    const validator = new RequestValidator()
        .positiveId('join.order_id', join.orderId)
        .positiveId('join.participant_id', join.participantId);
    if (!role) {
        validator.add('join.role', 'is required');
    }
    validator.throwIfInvalid();

    return { orderId: join.orderId, role: role!, participantId: join.participantId };
}

class ChatConnection {
    private session: ChatSession | undefined;
    private historySent = false;
    private closed = false;
    private readonly pending: ChatMessage[] = [];
    private queue: Promise<void> = Promise.resolve();

    constructor(
        private readonly chat: ChatService,
        private readonly call: ServerDuplexStream<ChatRequest, ChatResponse>,
    ) {
        call.on('data', (request: ChatRequest) => this.enqueue(() => this.handle(request)));
        call.on('end', () => this.enqueue(async () => this.close(() => this.call.end())));
        call.on('cancelled', () => this.close(() => undefined));
    }

    private enqueue(task: () => Promise<void>): void {
        this.queue = this.queue
            .then(() => (this.closed ? undefined : task()))
            .catch((error: unknown) => this.close(() => this.call.emit('error', toGrpcError(error))));
    }

    private close(finish: () => void): void {
        if (this.closed) {
            return;
        }
        this.closed = true;
        this.session?.leave();
        finish();
    }

    private async handle(request: ChatRequest): Promise<void> {
        switch (request.payload?.$case) {
            case 'join':
                return this.join(request.payload.join);
            case 'text':
                return this.send(request.payload.text);
            default:
                throw new ValidationError([{ field: 'payload', description: 'must be join or text' }]);
        }
    }

    private async join(join: JoinChat): Promise<void> {
        if (this.session) {
            throw new PreconditionError('ALREADY_JOINED', {
                type: 'CHAT_STREAM',
                subject: 'join',
                description: 'This stream has already joined a chat; open a new stream to join another',
            });
        }

        const participant = toParticipant(join);
        this.session = await this.chat.join(participant, (message) => this.deliver(message));
        if (this.closed) {
            this.session.leave();
            return;
        }

        const history = this.session.history;
        this.call.write({ payload: { $case: 'history', history: { messages: history.map(toProtoMessage) } } });
        this.historySent = true;

        const lastHistoryId = history.at(-1)?.id ?? 0;
        this.pending.filter((message) => message.id > lastHistoryId).forEach((message) => this.deliver(message));
    }

    private async send(text: string): Promise<void> {
        if (!this.session) {
            throw new PreconditionError('CHAT_NOT_JOINED', {
                type: 'CHAT_STREAM',
                subject: 'join',
                description: 'Send a join message before sending text',
            });
        }

        new RequestValidator().text('text', text, 500).throwIfInvalid();
        await this.chat.send(this.session.participant, text.trim());
    }

    private deliver(message: ChatMessage): void {
        if (this.closed) {
            return;
        }
        if (!this.historySent) {
            this.pending.push(message);
            return;
        }
        this.call.write({ payload: { $case: 'message', message: toProtoMessage(message) } });
    }
}

export class ChatController {
    constructor(private readonly chat: ChatService) {}

    readonly handlers: ChatServiceServer = {
        chat: (call) => {
            new ChatConnection(this.chat, call);
        },
    };
}
