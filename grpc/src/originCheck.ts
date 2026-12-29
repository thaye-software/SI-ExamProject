import { ResponderBuilder, ServerInterceptingCall, type ServerInterceptor, ServerListenerBuilder } from '@grpc/grpc-js';

import { permissionDenied } from './errors.js';

// The websites whose users may reach this API through a backend, separated by commas.
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

// CSRF protection. A browser never calls this API itself, a backend does it on the user's behalf. So the
// contract is that the backend passes on the Origin header it got from the browser, as original-origin metadata.
// If another website tricked the user's browser into calling that backend, that website's origin ends up here.
export const requireAllowedOrigin: ServerInterceptor = (method, call) => {
    // Reflection only describes the API. Postman and grpcurl call it without metadata.
    if (method.path.startsWith('/grpc.reflection.')) {
        return new ServerInterceptingCall(call);
    }

    // The listener sees the metadata before the RPC runs, and either passes it on or ends the call.
    const listener = new ServerListenerBuilder()
        .withOnReceiveMetadata((metadata, next) => {
            const origins = metadata.get('original-origin').map(String);
            if (origins.length > 0 && origins.every((origin) => allowedOrigins.includes(origin))) {
                next(metadata);
            } else {
                call.sendStatus(
                    permissionDenied('ORIGIN_NOT_ALLOWED', 'metadata.original-origin must be an allowed origin', {}),
                );
            }
        })
        .build();

    return new ServerInterceptingCall(call, new ResponderBuilder().withStart((next) => next(listener)).build());
};
