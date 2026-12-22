import { badRequest } from './errors.js';

const HTML_MARKUP = /<\s*[a-z!/?]/i;
// Control characters other than tab, line feed and carriage return.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const POSITIVE_INT = /^[1-9]\d{0,9}$/;

export function objectBody(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw badRequest('The request body must be a JSON object');
    }
    return value as Record<string, unknown>;
}

export function parseId(field: string, value: string): number {
    const id = Number(value);
    if (!POSITIVE_INT.test(value) || id > 2_147_483_647) {
        throw badRequest(`${field} must be a positive 32-bit integer`, field);
    }
    return id;
}

export function text(field: string, value: unknown, maxLength: number): string {
    if (typeof value !== 'string') throw badRequest(`${field} must be a string`, field);
    const trimmed = value.trim();
    if (trimmed.length === 0) throw badRequest(`${field} is required`, field);
    if (trimmed.length > maxLength) throw badRequest(`${field} must be at most ${maxLength} characters`, field);
    if (HTML_MARKUP.test(trimmed)) throw badRequest(`${field} must not contain HTML markup`, field);
    if (CONTROL_CHARACTERS.test(trimmed)) throw badRequest(`${field} must not contain control characters`, field);
    return trimmed;
}

export function optionalText(field: string, value: unknown, maxLength: number): string | undefined {
    if (value == null || value === '') return undefined;
    return text(field, value, maxLength);
}

export function optionalDate(field: string, value: unknown): Date | null {
    if (value == null || value === '') return null;
    if (typeof value !== 'string') throw badRequest(`${field} must be an ISO 8601 date-time string or null`, field);
    const date = new Date(value);
    if (Number.isNaN(date.valueOf()) || !/^\d{4}-\d{2}-\d{2}T/.test(value)) {
        throw badRequest(`${field} must be a valid ISO 8601 date-time string`, field);
    }
    return date;
}

export type Pagination = { page: number; size: number; q?: string };

export function pagination(query: unknown): Pagination {
    const input = (query ?? {}) as Record<string, unknown>;
    const pageText = input.page == null ? '1' : String(input.page);
    const sizeText = input.size == null ? '10' : String(input.size);
    const page = parseId('page', pageText);
    const size = parseId('size', sizeText);
    if (size > 50) throw badRequest('size must be between 1 and 50', 'size');
    const q = optionalText('q', input.q, 100);
    return { page, size, ...(q ? { q } : {}) };
}

