import { Metadata, status } from '@grpc/grpc-js';

import type { Any } from './generated/google/protobuf/any.js';
import { BadRequest, ErrorInfo, PreconditionFailure, ResourceInfo } from './generated/google/rpc/error_details.js';
import { Status } from './generated/google/rpc/status.js';

// An error the client is told about. Besides the status code and message it carries a google.rpc.Status
// in the grpc-status-details-bin trailer, so a client can read the details without parsing the message.
export class RpcError extends Error {
    readonly metadata = new Metadata();

    constructor(
        readonly code: status,
        readonly details: string,
        richDetails: Any[],
    ) {
        super(details);
        const rpcStatus = Status.encode({ code, message: details, details: richDetails }).finish();
        this.metadata.set('grpc-status-details-bin', Buffer.from(rpcStatus));
    }
}

export function invalidArgument(fieldViolations: { field: string; description: string }[]): RpcError {
    const message = fieldViolations.map(({ field, description }) => `${field} ${description}`).join('; ');
    return new RpcError(status.INVALID_ARGUMENT, message, [
        pack('BadRequest', BadRequest.encode({ fieldViolations }).finish()),
        errorInfo('INVALID_REQUEST', {}),
    ]);
}

export function notFound(resourceType: 'Customer' | 'Order', id: number): RpcError {
    const message = `${resourceType} ${id} does not exist`;
    const resourceName = `${resourceType.toLowerCase()}s/${id}`;
    return new RpcError(status.NOT_FOUND, message, [
        pack('ResourceInfo', ResourceInfo.encode({ resourceType, resourceName, owner: '', description: message }).finish()),
        errorInfo(`${resourceType.toUpperCase()}_NOT_FOUND`, { resource: resourceName }),
    ]);
}

export function failedPrecondition(reason: string, subject: string, message: string): RpcError {
    const violations = [{ type: reason, subject, description: message }];
    return new RpcError(status.FAILED_PRECONDITION, message, [
        pack('PreconditionFailure', PreconditionFailure.encode({ violations }).finish()),
        errorInfo(reason, { subject }),
    ]);
}

export function permissionDenied(reason: string, message: string, metadata: Record<string, string>): RpcError {
    return new RpcError(status.PERMISSION_DENIED, message, [errorInfo(reason, metadata)]);
}

// Anything that is not an RpcError is a bug or a failing database. It is logged, not described to the client.
export function toRpcError(error: unknown): RpcError {
    if (error instanceof RpcError) {
        return error;
    }
    console.error(error);
    return new RpcError(status.INTERNAL, 'Internal server error', []);
}

function errorInfo(reason: string, metadata: Record<string, string>): Any {
    return pack('ErrorInfo', ErrorInfo.encode({ reason, domain: 'fooddelivery.v1', metadata }).finish());
}

function pack(type: string, value: Uint8Array): Any {
    return { typeUrl: `type.googleapis.com/google.rpc.${type}`, value: Buffer.from(value) };
}
