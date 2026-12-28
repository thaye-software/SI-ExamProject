import {
    type Metadata,
    ResponderBuilder,
    ServerInterceptingCall,
    type ServerInterceptor,
    ServerListenerBuilder,
    status,
} from '@grpc/grpc-js';

import { PermissionError } from './errors.js';
import { toGrpcError } from './grpcErrors.js';

const BROWSER_HEADERS = ['origin', 'sec-fetch-site'];

function browserHeader(metadata: Metadata): string | undefined {
    return BROWSER_HEADERS.find((header) => metadata.get(header).length > 0);
}

export const rejectBrowserCalls: ServerInterceptor = (_method, call) => {
    const listener = new ServerListenerBuilder()
        .withOnReceiveMetadata((metadata, next) => {
            const header = browserHeader(metadata);
            if (!header) {
                next(metadata);
                return;
            }
            const error = toGrpcError(
                new PermissionError('BROWSER_CALL_REJECTED', 'Calls from web pages are not accepted', { header }),
            );
            call.sendStatus({ code: status.PERMISSION_DENIED, details: error.message, metadata: error.metadata });
        })
        .build();

    return new ServerInterceptingCall(call, new ResponderBuilder().withStart((next) => next(listener)).build());
};
