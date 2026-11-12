import { type FieldViolation, ValidationError } from './errors.js';

export class RequestValidator {
    private readonly violations: FieldViolation[] = [];

    positiveId(field: string, value: number): this {
        if (!Number.isInteger(value) || value <= 0) {
            this.add(field, 'must be a positive integer');
        }
        return this;
    }

    text(field: string, value: string, maxLength: number): this {
        const trimmed = value.trim();
        if (trimmed.length === 0) {
            this.add(field, 'is required');
        } else if (trimmed.length > maxLength) {
            this.add(field, `must be at most ${maxLength} characters`);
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
