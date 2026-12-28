import { type FieldViolation, ValidationError } from './errors.js';

// XSS protection. A `<` followed by a letter, `/`, `!` or `?` starts an HTML
// tag, closing tag, comment or processing instruction (`<script>`, `</b>`,
// `<!--`). Plain uses such as `<3` are still allowed.
const HTML_MARKUP = /<\s*[a-z!/?]/i;

// Control characters other than tab, line feed and carriage return.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

const MAX_INT32 = 2_147_483_647;
const MAX_CLOSE_AFTER_SECONDS = 60;

export class RequestValidator {
    private readonly violations: FieldViolation[] = [];

    positiveId(field: string, value: unknown): this {
        if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0 || value > MAX_INT32) {
            this.add(field, `must be a positive integer of at most ${MAX_INT32}`);
        }
        return this;
    }

    lastEventId(value: unknown): this {
        if (value === 0) {
            return this;
        }
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_INT32) {
            this.add('Last-Event-ID', `must be 0 or a positive integer of at most ${MAX_INT32}`);
        }
        return this;
    }

    text(field: string, value: unknown, maxLength: number): this {
        if (typeof value !== 'string') {
            this.add(field, 'is required');
            return this;
        }

        const trimmed = value.trim();
        if (trimmed.length === 0) {
            this.add(field, 'is required');
        } else if (trimmed.length > maxLength) {
            this.add(field, `must be at most ${maxLength} characters`);
        } else if (HTML_MARKUP.test(trimmed)) {
            this.add(field, 'must not contain HTML markup');
        } else if (CONTROL_CHARACTERS.test(trimmed)) {
            this.add(field, 'must not contain control characters');
        }
        return this;
    }

    add(field: string, description: string): this {
        this.violations.push({ field, description });
        return this;
    }

    throwIfInvalid(): void {
        if (this.violations.length > 0) {
            throw new ValidationError(this.violations);
        }
    }
}

export function parsePositiveId(field: string, raw: string): number {
    if (!/^[0-9]+$/.test(raw)) {
        throw new ValidationError([{ field, description: `must be a positive integer of at most ${MAX_INT32}` }]);
    }
    const value = Number(raw);
    new RequestValidator().positiveId(field, value).throwIfInvalid();
    return value;
}

export function parseCloseAfter(raw: string | null): number | undefined {
    if (raw === null) {
        return undefined;
    }
    const seconds = /^[0-9]+$/.test(raw) ? Number(raw) : 0;
    if (seconds < 1 || seconds > MAX_CLOSE_AFTER_SECONDS) {
        throw new ValidationError([
            { field: 'closeAfter', description: `must be a whole number of seconds from 1 to ${MAX_CLOSE_AFTER_SECONDS}` },
        ]);
    }
    return seconds;
}

export function parseLastEventId(raw: string | undefined): number | undefined {
    if (raw === undefined) {
        return undefined;
    }
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
        return undefined;
    }
    if (!/^[0-9]+$/.test(trimmed)) {
        throw new ValidationError([
            { field: 'Last-Event-ID', description: `must be 0 or a positive integer of at most ${MAX_INT32}` },
        ]);
    }
    const value = Number(trimmed);
    new RequestValidator().lastEventId(value).throwIfInvalid();
    return value;
}
