import type { IncomingMessage, ServerResponse } from 'node:http';

import { HttpError } from '../shared/errors.js';
import { isJsonContentType, readJsonBody, writeJson } from '../shared/http.js';
import { parsePositiveId, RequestValidator } from '../shared/validation.js';
import { chatPayload, parseChatRole } from './chatTypes.js';
import type { ChatService } from './interface/chatService.js';

export class ChatHandler {
    constructor(private readonly chat: ChatService) {}

    async send(request: IncomingMessage, response: ServerResponse, orderIdRaw: string): Promise<void> {
        if (!isJsonContentType(request.headers['content-type'])) {
            throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json');
        }

        const orderId = parsePositiveId('orderId', orderIdRaw);
        const body = await readJsonBody(request);
        const input = validateChat(body);
        const message = await this.chat.send(
            { orderId, role: input.role, participantId: input.participantId },
            input.text,
        );
        writeJson(response, 201, { message: chatPayload(message) });
    }
}

function validateChat(body: Record<string, unknown>): {
    role: NonNullable<ReturnType<typeof parseChatRole>>;
    participantId: number;
    text: string;
} {
    const validator = new RequestValidator().positiveId('participantId', body.participantId);
    const role = parseChatRole(body.role);
    if (!role) {
        validator.add('role', 'must be customer or courier');
    }
    validator.text('text', body.text, 500);
    validator.throwIfInvalid();
    return {
        role: role!,
        participantId: body.participantId as number,
        text: (body.text as string).trim(),
    };
}
