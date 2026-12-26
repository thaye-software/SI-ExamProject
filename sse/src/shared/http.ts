import type { IncomingMessage, ServerResponse } from 'node:http';

import {
    DomainError,
    HttpError,
    NotFoundError,
    PermissionError,
    PreconditionError,
    ValidationError,
} from './errors.js';

export const MAX_BODY_BYTES = 32 * 1024;

export const UNKNOWN_PATH_MESSAGE =
    'Use POST /orders, POST /orders/{id}/status, POST /orders/{id}/messages, or GET /orders/{id}/events';

export type JsonBody = Record<string, unknown>;

export function writeJson(response: ServerResponse, status: number, body: unknown): void {
    const payload = JSON.stringify(body);
    response.writeHead(status, {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
    });
    response.end(payload);
}

export function isJsonContentType(value: string | undefined): boolean {
    if (!value) {
        return false;
    }
    const mediaType = value.split(';')[0]?.trim().toLowerCase();
    return mediaType === 'application/json';
}

export async function readJsonBody(request: IncomingMessage): Promise<JsonBody> {
    const chunks: Buffer[] = [];
    let size = 0;

    for await (const chunk of request) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += buffer.length;
        if (size > MAX_BODY_BYTES) {
            throw new ValidationError([{ field: 'body', description: 'must be at most 32768 bytes' }]);
        }
        chunks.push(buffer);
    }

    const raw = Buffer.concat(chunks).toString('utf8');
    if (raw.trim().length === 0) {
        throw new HttpError(400, 'INVALID_REQUEST', 'Body must be JSON');
    }

    let parsed: unknown;
    try {
        parsed = JSON.parse(raw) as unknown;
    } catch {
        throw new HttpError(400, 'INVALID_REQUEST', 'Body must be JSON');
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new ValidationError([{ field: 'body', description: 'must be a JSON object' }]);
    }

    return parsed as JsonBody;
}

export function errorBody(error: unknown): { status: number; body: Record<string, unknown> } {
    if (error instanceof HttpError) {
        return { status: error.status, body: { code: error.code, message: error.message, ...error.extra } };
    }
    if (error instanceof ValidationError) {
        return {
            status: 400,
            body: {
                code: 'INVALID_REQUEST',
                message: error.message,
                violations: error.violations,
            },
        };
    }
    if (error instanceof NotFoundError) {
        return { status: 404, body: { code: error.reason, message: error.message } };
    }
    if (error instanceof PermissionError) {
        return { status: 403, body: { code: error.reason, message: error.message } };
    }
    if (error instanceof PreconditionError) {
        return { status: 409, body: { code: error.reason, message: error.message } };
    }
    if (error instanceof DomainError) {
        return { status: 400, body: { code: error.reason, message: error.message } };
    }
    return { status: 500, body: { code: 'INTERNAL', message: 'Unexpected error.' } };
}

export function writeError(response: ServerResponse, error: unknown): void {
    if (!(error instanceof DomainError) && !(error instanceof HttpError)) {
        console.error(error);
    }
    const mapped = errorBody(error);
    writeJson(response, mapped.status, mapped.body);
}
