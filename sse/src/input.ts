import type { IncomingMessage } from 'node:http';

import { ApiError } from './http.js';

const MAX_BODY_BYTES = 32 * 1024;

// The largest value a PostgreSQL integer column holds.
export const MAX_ID = 2_147_483_647;
const ID_RULE = `must be a positive integer of at most ${MAX_ID}`;

// XSS protection. A `<` followed by a letter, `/`, `!` or `?` starts an HTML
// tag, closing tag, comment or processing instruction (`<script>`, `</b>`,
// `<!--`). Plain uses such as `<3` are still allowed.
const HTML_MARKUP = /<\s*[a-z!/?]/i;

// Control characters other than tab, line feed and carriage return.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

type Violation = { field: string; description: string };

function invalidRequest(violations: Violation[]): ApiError {
    const message = violations.map((violation) => `${violation.field} ${violation.description}`).join('; ');
    return new ApiError(400, 'INVALID_REQUEST', message, { violations });
}

// The {id} in /orders/{id}/...
export function readOrderId(url: URL): number {
    return wholeNumber('orderId', url.pathname.split('/')[2] ?? '', 1, MAX_ID, ID_RULE);
}

// For numbers that arrive as text, in the path, the query string or a header.
export function wholeNumber(field: string, text: string, min: number, max: number, rule: string): number {
    const value = /^[0-9]+$/.test(text) ? Number(text) : NaN;
    if (value >= min && value <= max) {
        return value;
    }
    throw invalidRequest([{ field, description: rule }]);
}

export async function readBody(request: IncomingMessage): Promise<Body> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of request as AsyncIterable<Buffer>) {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) {
            throw invalidRequest([{ field: 'body', description: `must be at most ${MAX_BODY_BYTES} bytes` }]);
        }
        chunks.push(chunk);
    }

    let json: unknown;
    try {
        json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
        throw new ApiError(400, 'INVALID_REQUEST', 'Body must be JSON');
    }

    if (typeof json !== 'object' || json === null || Array.isArray(json)) {
        throw invalidRequest([{ field: 'body', description: 'must be a JSON object' }]);
    }
    return new Body(json as Record<string, unknown>);
}

// Reads one field at a time and remembers everything that is wrong, so the client gets all problems at once.
// The values can be trusted after throwIfInvalid().
export class Body {
    private readonly violations: Violation[] = [];

    constructor(private readonly json: Record<string, unknown>) {}

    id(field: string): number {
        const value = this.json[field];
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > MAX_ID) {
            this.reject(field, ID_RULE);
        }
        return value as number;
    }

    text(field: string, maxLength: number): string {
        return this.checkText(field, this.json[field], maxLength);
    }

    textList(field: string, maxItems: number, maxLength: number): string[] {
        const value = this.json[field];
        if (!Array.isArray(value) || value.length === 0) {
            this.reject(field, 'must contain at least one item');
            return [];
        }
        if (value.length > maxItems) {
            this.reject(field, `must contain at most ${maxItems} items`);
            return [];
        }
        return value.map((item, index) => this.checkText(`${field}[${index}]`, item, maxLength));
    }

    // Accepts any casing, so 'courier' and 'COURIER' both match COURIER.
    oneOf<Option extends string>(field: string, options: Option[], rule: string): Option {
        const value = this.json[field];
        const match = options.find((option) => typeof value === 'string' && option === value.trim().toUpperCase());
        if (!match) {
            this.reject(field, rule);
        }
        return match as Option;
    }

    throwIfInvalid(): void {
        if (this.violations.length > 0) {
            throw invalidRequest(this.violations);
        }
    }

    private checkText(field: string, value: unknown, maxLength: number): string {
        const text = typeof value === 'string' ? value.trim() : '';
        if (text === '') {
            this.reject(field, 'is required');
        } else if (text.length > maxLength) {
            this.reject(field, `must be at most ${maxLength} characters`);
        } else if (HTML_MARKUP.test(text)) {
            this.reject(field, 'must not contain HTML markup');
        } else if (CONTROL_CHARACTERS.test(text)) {
            this.reject(field, 'must not contain control characters');
        }
        return text;
    }

    private reject(field: string, description: string): void {
        this.violations.push({ field, description });
    }
}
