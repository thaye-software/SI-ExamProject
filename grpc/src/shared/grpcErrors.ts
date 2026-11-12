import { Metadata, type ServerErrorResponse, status } from '@grpc/grpc-js';

import type { Any } from '../generated/google/protobuf/any.js';
import { BadRequest, ErrorInfo, PreconditionFailure, ResourceInfo } from '../generated/google/rpc/error_details.js';
import { Status } from '../generated/google/rpc/status.js';
import { type DomainError, NotFoundError, PermissionError, PreconditionError, ValidationError } from './errors.js';

const ERROR_DOMAIN = 'fooddelivery.v1';
const STATUS_DETAILS_TRAILER = 'grpc-status-details-bin';

type Detail = { typeName: string; value: Uint8Array };

function pack(detail: Detail): Any {
    return { typeUrl: `type.googleapis.com/${detail.typeName}`, value: Buffer.from(detail.value) };
}

function errorInfo(error: DomainError, metadata: Record<string, string> = {}): Detail {
    return {
        typeName: 'google.rpc.ErrorInfo',
        value: ErrorInfo.encode({ reason: error.reason, domain: ERROR_DOMAIN, metadata }).finish(),
    };
}

function grpcError(code: status, message: string, details: Detail[]): ServerErrorResponse {
    const rpcStatus = Status.encode({ code, message, details: details.map(pack) }).finish();
    const metadata = new Metadata();
    metadata.set(STATUS_DETAILS_TRAILER, Buffer.from(rpcStatus));

    return Object.assign(new Error(message), { code, details: message, metadata });
}

export function toGrpcError(error: unknown): ServerErrorResponse {
    if (error instanceof ValidationError) {
        return grpcError(status.INVALID_ARGUMENT, error.message, [
            { typeName: 'google.rpc.BadRequest', value: BadRequest.encode({ fieldViolations: error.violations }).finish() },
            errorInfo(error),
        ]);
    }

    if (error instanceof NotFoundError) {
        return grpcError(status.NOT_FOUND, error.message, [
            {
                typeName: 'google.rpc.ResourceInfo',
                value: ResourceInfo.encode({
                    resourceType: error.resourceType,
                    resourceName: error.resourceName,
                    owner: '',
                    description: error.message,
                }).finish(),
            },
            errorInfo(error, { resource: error.resourceName }),
        ]);
    }

    if (error instanceof PreconditionError) {
        return grpcError(status.FAILED_PRECONDITION, error.message, [
            {
                typeName: 'google.rpc.PreconditionFailure',
                value: PreconditionFailure.encode({ violations: [error.violation] }).finish(),
            },
            errorInfo(error, { subject: error.violation.subject }),
        ]);
    }

    if (error instanceof PermissionError) {
        return grpcError(status.PERMISSION_DENIED, error.message, [errorInfo(error, error.metadata)]);
    }

    console.error(error);
    return grpcError(status.INTERNAL, 'Internal server error', []);
}
