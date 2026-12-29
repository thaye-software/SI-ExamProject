import type { FastifyRequest } from 'fastify';

import { badRequest } from './replies.js';

// The largest value a PostgreSQL integer column holds.
const MAX_ID = 2_147_483_647;

// XSS protection. A `<` followed by a letter, `/`, `!` or `?` starts an HTML
// tag, closing tag, comment or processing instruction (`<script>`, `</b>`,
// `<!--`). Plain uses such as `<3` are still allowed.
const HTML_MARKUP = /<\s*[a-z!/?]/i;

// Control characters other than tab, line feed and carriage return.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

export function readBody(request: FastifyRequest): Record<string, unknown> {
    const body = request.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw badRequest('The request body must be a JSON object');
    }
    return body as Record<string, unknown>;
}

export function readQuery(request: FastifyRequest): Record<string, unknown> {
    return request.query as Record<string, unknown>;
}

// ?page=&size=&q= on every collection. q is '' when the client is not searching.
export function readPage(request: FastifyRequest): { page: number; size: number; q: string } {
    const query = readQuery(request);
    const page = readId('page', query.page ?? 1);
    const size = readId('size', query.size ?? 10);
    if (size > 50) throw badRequest('size must be between 1 and 50', 'size');
    return { page, size, q: readOptionalText('q', query.q, 100) ?? '' };
}

// The {id} in /clubs/{id} and the other items.
export function readPathId(request: FastifyRequest): number {
    return readId('id', (request.params as { id: string }).id);
}

export function readId(field: string, value: unknown): number {
    const text = String(value ?? '');
    if (!/^[1-9]\d{0,9}$/.test(text) || Number(text) > MAX_ID) {
        throw badRequest(`${field} must be a positive 32-bit integer`, field);
    }
    return Number(text);
}

export function readText(field: string, value: unknown, maxLength: number): string {
    if (typeof value !== 'string') throw badRequest(`${field} must be a string`, field);
    const text = value.trim();
    if (text === '') throw badRequest(`${field} is required`, field);
    if (text.length > maxLength) throw badRequest(`${field} must be at most ${maxLength} characters`, field);
    if (HTML_MARKUP.test(text)) throw badRequest(`${field} must not contain HTML markup`, field);
    if (CONTROL_CHARACTERS.test(text)) throw badRequest(`${field} must not contain control characters`, field);
    return text;
}

export function readOptionalText(field: string, value: unknown, maxLength: number): string | undefined {
    return isMissing(value) ? undefined : readText(field, value, maxLength);
}

// Accepts any casing, so 'draft' and 'DRAFT' both match DRAFT.
export function readOptionalChoice<Option extends string>(
    field: string,
    value: unknown,
    options: Option[],
    rule: string,
): Option | undefined {
    if (isMissing(value)) return undefined;
    const match = options.find((option) => option === String(value).toUpperCase());
    if (!match) throw badRequest(`${field} ${rule}`, field);
    return match;
}

function isMissing(value: unknown): boolean {
    return value === undefined || value === null || value === '';
}
