import { type FieldViolation, invalidArgument } from './errors.js';

// XSS protection. A `<` followed by a letter, `/`, `!` or `?` starts an HTML
// tag, closing tag, comment or processing instruction (`<script>`, `</b>`,
// `<!--`). Plain uses such as `<3` or `a < b` are still allowed.
const HTML_MARKUP = /<\s*[a-z!/?]/i;

// Control characters other than tab, line feed and carriage return.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

const MAX_INT32 = 2_147_483_647;

/** Collects every invalid field, so one INVALID_ARGUMENT error can list them all. */
export class RequestValidator {
    private readonly violations: FieldViolation[] = [];

    positiveId(field: string, value: number): this {
        if (!Number.isInteger(value) || value <= 0 || value > MAX_INT32) {
            this.add(field, `must be a positive integer of at most ${MAX_INT32}`);
        }
        return this;
    }

    text(field: string, value: string, maxLength: number): this {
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
            throw invalidArgument(this.violations);
        }
    }
}
