import { GraphQLError } from 'graphql';

// XSS protection, same rule as the gRPC API. A `<` followed by a letter, `/`,
// `!` or `?` starts an HTML tag, closing tag, comment or processing
// instruction (`<script>`, `</b>`, `<!--`). Plain uses such as `<3` are allowed.
const HTML_MARKUP = /<\s*[a-z!/?]/i;

// Control characters other than tab, line feed and carriage return.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

const POSITIVE_INT = /^[1-9]\d{0,9}$/;

export function badInput(field: string, description: string): GraphQLError {
    return new GraphQLError(`${field} ${description}`, { extensions: { code: 'BAD_USER_INPUT', field } });
}

/** GraphQL `ID` arrives as a string; only positive 32-bit integers are valid ids here. */
export function parseId(field: string, value: string): number {
    const id = Number(value);
    if (!POSITIVE_INT.test(value) || id > 2_147_483_647) {
        throw badInput(field, 'must be a positive integer');
    }
    return id;
}

/** Returns the trimmed text, or throws BAD_USER_INPUT. */
export function text(field: string, value: string, maxLength: number): string {
    const trimmed = value.trim();
    if (trimmed.length === 0) throw badInput(field, 'is required');
    if (trimmed.length > maxLength) throw badInput(field, `must be at most ${maxLength} characters`);
    if (HTML_MARKUP.test(trimmed)) throw badInput(field, 'must not contain HTML markup');
    if (CONTROL_CHARACTERS.test(trimmed)) throw badInput(field, 'must not contain control characters');
    return trimmed;
}
