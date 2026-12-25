export type FieldViolation = {
    field: string;
    description: string;
};

export type PreconditionViolation = {
    type: string;
    subject: string;
    description: string;
};

const RESOURCE_COLLECTIONS = {
    Customer: 'customers',
    Courier: 'couriers',
    Order: 'orders',
} as const;

export type ResourceType = keyof typeof RESOURCE_COLLECTIONS;

export function resourceName(resourceType: ResourceType, resourceId: number): string {
    return `${RESOURCE_COLLECTIONS[resourceType]}/${resourceId}`;
}

export abstract class DomainError extends Error {
    abstract readonly reason: string;
}

export class ValidationError extends DomainError {
    readonly reason = 'INVALID_REQUEST';

    constructor(readonly violations: FieldViolation[]) {
        super(violations.map((violation) => `${violation.field} ${violation.description}`).join('; '));
    }
}

export class NotFoundError extends DomainError {
    readonly reason: string;
    readonly resourceName: string;

    constructor(readonly resourceType: ResourceType, readonly resourceId: number) {
        super(`${resourceType} ${resourceId} does not exist`);
        this.reason = `${resourceType.toUpperCase()}_NOT_FOUND`;
        this.resourceName = resourceName(resourceType, resourceId);
    }
}

export class PreconditionError extends DomainError {
    constructor(readonly reason: string, readonly violation: PreconditionViolation) {
        super(violation.description);
    }
}

export class PermissionError extends DomainError {
    constructor(
        readonly reason: string,
        message: string,
        readonly metadata: Record<string, string> = {},
    ) {
        super(message);
    }
}

export class HttpError extends Error {
    constructor(
        readonly status: number,
        readonly code: string,
        message: string,
        readonly extra: Record<string, unknown> = {},
    ) {
        super(message);
    }
}
