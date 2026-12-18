import { Metadata, type ServerErrorResponse, status } from '@grpc/grpc-js';

import { BadRequest, ErrorInfo, PreconditionFailure, ResourceInfo } from './generated/google/rpc/error_details.js';
import { Status } from './generated/google/rpc/status.js';

// gRPC's richer error model: every error is a standard status code, plus a
// google.rpc.Status in the grpc-status-details-bin trailer. The Status holds
// typed details (which fields were invalid, which resource was missing) and
// an ErrorInfo with a machine-readable reason.

const ERROR_DOMAIN = 'fooddelivery.v1';

export class GrpcError extends Error implements ServerErrorResponse {
    readonly details: string;
    readonly metadata = new Metadata();

    constructor(readonly code: status, message: string, details: Detail[]) {
        super(message);
        this.details = message;
        const rpcStatus = Status.encode({
            code,
            message,
            details: details.map(({ typeName, value }) => ({ typeUrl: `type.googleapis.com/${typeName}`, value: Buffer.from(value) })),
        }).finish();
        this.metadata.set('grpc-status-details-bin', Buffer.from(rpcStatus));
    }
}

type Detail = { typeName: string; value: Uint8Array };

function errorInfo(reason: string, metadata: Record<string, string> = {}): Detail {
    return { typeName: 'google.rpc.ErrorInfo', value: ErrorInfo.encode({ reason, domain: ERROR_DOMAIN, metadata }).finish() };
}

export type FieldViolation = { field: string; description: string };

/** INVALID_ARGUMENT, listing every invalid field. */
export function invalidArgument(fieldViolations: FieldViolation[]): GrpcError {
    const message = fieldViolations.map(({ field, description }) => `${field} ${description}`).join('; ');
    return new GrpcError(status.INVALID_ARGUMENT, message, [
        { typeName: 'google.rpc.BadRequest', value: BadRequest.encode({ fieldViolations }).finish() },
        errorInfo('INVALID_REQUEST'),
    ]);
}

const COLLECTIONS = { Customer: 'customers', Order: 'orders' } as const;

/** The resource name used in error details, e.g. `orders/1`. */
export function resourceName(type: keyof typeof COLLECTIONS, id: number): string {
    return `${COLLECTIONS[type]}/${id}`;
}

/** NOT_FOUND, naming the missing resource. */
export function notFound(type: keyof typeof COLLECTIONS, id: number): GrpcError {
    const message = `${type} ${id} does not exist`;
    const name = resourceName(type, id);
    return new GrpcError(status.NOT_FOUND, message, [
        {
            typeName: 'google.rpc.ResourceInfo',
            value: ResourceInfo.encode({ resourceType: type, resourceName: name, owner: '', description: message }).finish(),
        },
        errorInfo(`${type.toUpperCase()}_NOT_FOUND`, { resource: name }),
    ]);
}

/** FAILED_PRECONDITION: the request is valid, but the system is not in a state to carry it out. */
export function failedPrecondition(reason: string, subject: string, description: string): GrpcError {
    return new GrpcError(status.FAILED_PRECONDITION, description, [
        {
            typeName: 'google.rpc.PreconditionFailure',
            value: PreconditionFailure.encode({ violations: [{ type: reason, subject, description }] }).finish(),
        },
        errorInfo(reason, { subject }),
    ]);
}

/** PERMISSION_DENIED. */
export function permissionDenied(reason: string, message: string, metadata: Record<string, string> = {}): GrpcError {
    return new GrpcError(status.PERMISSION_DENIED, message, [errorInfo(reason, metadata)]);
}

/** Passes a GrpcError through; anything else is a bug, so it is logged and sent as INTERNAL without its message. */
export function toGrpcError(error: unknown): GrpcError {
    if (error instanceof GrpcError) {
        return error;
    }
    console.error(error);
    return new GrpcError(status.INTERNAL, 'Internal server error', []);
}
