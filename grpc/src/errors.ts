import { status } from '@grpc/grpc-js';

// An error the client is told about: a standard gRPC status code and a message.
export class RpcError extends Error {
    constructor(
        readonly code: status,
        readonly details: string,
    ) {
        super(details);
    }
}

// Anything that is not an RpcError is a bug or a failing database. It is logged, not described to the client.
export function toRpcError(error: unknown): RpcError {
    if (error instanceof RpcError) {
        return error;
    }
    console.error(error);
    return new RpcError(status.INTERNAL, 'Internal server error');
}
