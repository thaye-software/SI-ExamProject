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

// CSRF protection. This API is called by backend services and tools such as
// Postman and grpcurl, never by a web page. Browsers add `Origin` to every
// cross-origin POST and `Sec-Fetch-Site` to every request, and page scripts
// cannot remove either, so a call carrying them was made by a web page and is
// refused before it reaches a handler.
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
