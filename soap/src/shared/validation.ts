import { fault } from './faults.js';

export function requireId(value: unknown, field = 'id'): number {
    if (!Number.isInteger(value)) {
        throw fault('ValidationFault', `${field} must be an integer`);
    }

    return value as number;
}

export function text(value: unknown, field: string, maxLength: number): string {
    if (typeof value !== 'string') {
        throw fault('ValidationFault', `${field} is required`);
    }

    assertAllowedCharacters(value, field);

    const trimmed = value.trim();
    if (trimmed.length === 0) {
        throw fault('ValidationFault', `${field} is required`);
    }

    if (trimmed.length > maxLength) {
        throw fault('ValidationFault', `${field} must be at most ${maxLength} characters`);
    }

    return trimmed;
}

function assertAllowedCharacters(value: string, field: string): void {
    for (const character of value) {
        const code = character.charCodeAt(0);
        if (code === 0x09 || code === 0x0a || code === 0x0d) {
            continue;
        }

        if (code <= 0x1f || code === 0x7f) {
            throw fault('ValidationFault', `${field} contains a disallowed character`);
        }
    }
}
