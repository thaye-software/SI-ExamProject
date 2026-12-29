import { fault } from './faults.js';

// What node-soap read from the request element. It converts an xsd:int to a number, but does not check the
// rest of the WSDL, so every field is checked here. An empty element arrives as null.
export type Input = Record<string, unknown> | null;

export function integer(input: Input, field: string): number {
    const value = input?.[field];
    if (!Number.isInteger(value)) {
        throw fault('ValidationFault', `${field} must be an integer`);
    }
    return value as number;
}

export function text(input: Input, field: string, maxLength: number): string {
    const value = input?.[field];
    if (typeof value !== 'string') {
        throw fault('ValidationFault', `${field} is required`);
    }
    // Control characters, except tab and line breaks.
    if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)) {
        throw fault('ValidationFault', `${field} contains a disallowed character`);
    }

    const trimmed = value.trim();
    if (trimmed === '') {
        throw fault('ValidationFault', `${field} is required`);
    }
    if (trimmed.length > maxLength) {
        throw fault('ValidationFault', `${field} must be at most ${maxLength} characters`);
    }
    return trimmed;
}

export function optionalText(input: Input, field: string, maxLength: number): string | null {
    const value = input?.[field] ?? '';
    const isBlank = typeof value === 'string' && value.trim() === '';
    return isBlank ? null : text(input, field, maxLength);
}
