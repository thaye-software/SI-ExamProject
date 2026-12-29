import { ApiError, invalidRequest } from './replies.js';

// The largest value a PostgreSQL integer column holds.
const MAX_ID = 2_147_483_647;

// XSS protection. A `<` followed by a letter, `/`, `!` or `?` starts an HTML
// tag, closing tag, comment or processing instruction (`<script>`, `</b>`,
// `<!--`). Plain uses such as `<3` are still allowed.
const HTML_MARKUP = /<\s*[a-z!/?]/i;

// Control characters other than tab, line feed and carriage return.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

export function parseMessage(text: string): Message {
    try {
        return new Message(JSON.parse(text));
    } catch {
        throw new ApiError('INVALID_REQUEST', 'Message must be JSON');
    }
}

// Reads one field at a time and remembers everything that is wrong, so the client gets all problems at once.
// The values can be trusted after throwIfInvalid().
export class Message {
    private readonly violations: { field: string; description: string }[] = [];
    private readonly json: Record<string, unknown>;

    // Valid JSON can also be null or a plain number, which have no fields to read.
    constructor(json: unknown) {
        this.json = Object(json);
    }

    get type(): unknown {
        return this.json.type;
    }

    // An error repeats the client's requestId, so the client can tell which message failed.
    get requestId(): string | undefined {
        const value = this.json.requestId;
        return typeof value === 'string' && value !== '' ? value : undefined;
    }

    id(field: string): number {
        const value = this.json[field];
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > MAX_ID) {
            this.reject(field, `must be a positive integer of at most ${MAX_ID}`);
        }
        return value as number;
    }

    text(field: string, maxLength: number): string {
        return this.checkText(field, trimmed(this.json[field]), maxLength);
    }

    // Not trimmed, because the client has to recognise it in the reply.
    exactText(field: string, maxLength: number): string {
        const value = this.json[field];
        return this.checkText(field, typeof value === 'string' ? value : '', maxLength);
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
        return value.map((item, index) => this.checkText(`${field}[${index}]`, trimmed(item), maxLength));
    }

    // Accepts any casing, so 'courier' and 'COURIER' both match COURIER.
    role(field: string): 'CUSTOMER' | 'COURIER' {
        const role = trimmed(this.json[field]).toUpperCase();
        if (role === '') {
            this.reject(field, 'is required');
        } else if (role !== 'CUSTOMER' && role !== 'COURIER') {
            this.reject(field, 'must be customer or courier');
        }
        return role as 'CUSTOMER' | 'COURIER';
    }

    throwIfInvalid(): void {
        if (this.violations.length > 0) {
            throw invalidRequest(this.violations);
        }
    }

    private checkText(field: string, text: string, maxLength: number): string {
        if (text.trim() === '') {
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

function trimmed(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}
