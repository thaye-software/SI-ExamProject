import type { handleUnaryCall } from '@grpc/grpc-js';

import { toGrpcError } from './grpcErrors.js';

export function unary<Request, Response>(
    handler: (request: Request) => Promise<Response>,
): handleUnaryCall<Request, Response> {
    return (call, callback) => {
        handler(call.request).then(
            (response) => callback(null, response),
            (error: unknown) => callback(toGrpcError(error)),
        );
    };
}
