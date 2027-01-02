import { status } from '@grpc/grpc-js';

import { RpcError } from './errors.js';

// XSS protection. A `<` followed by a letter, `/`, `!` or `?` starts an HTML
// tag, closing tag, comment or processing instruction (`<script>`, `</b>`,
// `<!--`). Plain uses such as `<3` or `a < 5` are still allowed.
const HTML_MARKUP = /<\s*[a-z!/?]/i;

// Control characters other than tab, line feed and carriage return.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

// The largest int32, which is also the largest value a PostgreSQL integer column holds.
const MAX_ID = 2_147_483_647;

// Collects everything that is wrong with a request, so the client gets all problems at once.
export class InputCheck {
    private readonly problems: string[] = [];

    reject(field: string, description: string): void {
        this.problems.push(`${field} ${description}`);
    }

    id(field: string, value: number): void {
        if (!Number.isInteger(value) || value < 1 || value > MAX_ID) {
            this.reject(field, `must be a positive integer of at most ${MAX_ID}`);
        }
    }

    // Metadata values always arrive as text.
    idFromText(field: string, text: string): number {
        if (text === '') {
            this.reject(field, 'is required');
        } else {
            this.id(field, Number(text));
        }
        return Number(text);
    }

    text(field: string, text: string, maxLength: number): void {
        if (text === '') {
            this.reject(field, 'is required');
        } else if (text.length > maxLength) {
            this.reject(field, `must be at most ${maxLength} characters`);
        } else if (HTML_MARKUP.test(text)) {
            this.reject(field, 'must not contain HTML markup');
        } else if (CONTROL_CHARACTERS.test(text)) {
            this.reject(field, 'must not contain control characters');
        }
    }

    throwIfInvalid(): void {
        if (this.problems.length > 0) {
            throw new RpcError(status.INVALID_ARGUMENT, this.problems.join('; '));
        }
    }
}
