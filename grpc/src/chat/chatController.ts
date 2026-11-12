import type { Metadata, ServerDuplexStream } from '@grpc/grpc-js';

import {
    ChatRole as ProtoChatRole,
    type ChatMessage as ProtoChatMessage,
    type ChatRequest,
    type ChatResponse,
    type ChatServiceServer,
} from '../generated/fooddelivery/v1/food_delivery.js';
import { toGrpcError } from '../shared/grpcErrors.js';
import { RequestValidator } from '../shared/validation.js';
import type { ChatMessage, ChatParticipant, ChatRole, ChatSession } from './chatTypes.js';
import type { ChatService } from './interface/chatService.js';

const ROLE_TO_PROTO: Record<ChatRole, ProtoChatRole> = {
    CUSTOMER: ProtoChatRole.CHAT_ROLE_CUSTOMER,
    COURIER: ProtoChatRole.CHAT_ROLE_COURIER,
};

const METADATA_ROLES = new Map<string, ChatRole>([
    ['customer', 'CUSTOMER'],
    ['courier', 'COURIER'],
]);

function toProtoMessage(message: ChatMessage): ProtoChatMessage {
    return { ...message, role: ROLE_TO_PROTO[message.role] };
}

function readMetadata(metadata: Metadata, key: string): string {
    const value = metadata.get(key)[0];
    return typeof value === 'string' ? value.trim() : '';
}

function readId(validator: RequestValidator, metadata: Metadata, key: string): number {
    const value = readMetadata(metadata, key);
    if (value === '') {
        validator.add(`metadata.${key}`, 'is required');
        return 0;
    }
    const id = Number(value);
    validator.positiveId(`metadata.${key}`, id);
    return id;
}

// Opening a Chat stream joins the chat named in the call's metadata.
function toParticipant(metadata: Metadata): ChatParticipant {
    const validator = new RequestValidator();
    const orderId = readId(validator, metadata, 'order-id');
    const participantId = readId(validator, metadata, 'participant-id');
    const roleValue = readMetadata(metadata, 'role').toLowerCase();
    const role = METADATA_ROLES.get(roleValue);
    if (!role) {
        validator.add('metadata.role', roleValue === '' ? 'is required' : 'must be customer or courier');
    }
    validator.throwIfInvalid();

    return { orderId, role: role!, participantId };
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
        this.enqueue(() => this.join());
        call.on('data', (request: ChatRequest) => this.enqueue(() => this.send(request.text)));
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

    private async join(): Promise<void> {
        const participant = toParticipant(this.call.metadata);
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
        // Tasks only run while the stream is open, and a failed join closes it.
        const session = this.session!;
        new RequestValidator().text('text', text, 500).throwIfInvalid();
        await this.chat.send(session.participant, text.trim());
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
