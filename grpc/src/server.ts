import 'dotenv/config';

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { ReflectionService } from '@grpc/reflection';

import { connectShards } from '../database/shards.js';
import { permissionDenied } from './errors.js';
import { ChatServiceService, OrderServiceService } from './generated/fooddelivery/v1/food_delivery.js';
import { chatService, orderService } from './services.js';

const PROTO_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'proto');
const PORT = Number(process.env.GRPC_PORT) || 50051;

const shards = connectShards();

// CSRF protection. This API is called by backend services and tools such as
// Postman and grpcurl, never by a web page. Browsers add `Origin` to every
// cross-origin POST and `Sec-Fetch-Site` to every request, and page scripts
// cannot remove either, so a call carrying them was made by a web page and is
// refused before it reaches a handler.
const rejectBrowserCalls: grpc.ServerInterceptor = (_method, call) => {
    const listener = new grpc.ServerListenerBuilder()
        .withOnReceiveMetadata((metadata, next) => {
            const header = ['origin', 'sec-fetch-site'].find((name) => metadata.get(name).length > 0);
            if (!header) {
                next(metadata);
                return;
            }
            const error = permissionDenied('BROWSER_CALL_REJECTED', 'Calls from web pages are not accepted', { header });
            call.sendStatus({ code: error.code, details: error.details, metadata: error.metadata });
        })
        .build();

    return new grpc.ServerInterceptingCall(call, new grpc.ResponderBuilder().withStart((next) => next(listener)).build());
};

const server = new grpc.Server({ interceptors: [rejectBrowserCalls] });
server.addService(OrderServiceService, orderService(shards));
server.addService(ChatServiceService, chatService(shards));

// Server reflection lets Postman and grpcurl list the services and their
// messages without a copy of the .proto file.
const reflectedProtos = protoLoader.loadSync(
    ['fooddelivery/v1/food_delivery.proto', 'google/rpc/status.proto', 'google/rpc/error_details.proto'],
    { includeDirs: [PROTO_DIR] },
);
new ReflectionService(reflectedProtos).addToServer(server);

server.bindAsync(`0.0.0.0:${PORT}`, grpc.ServerCredentials.createInsecure(), (error, port) => {
    if (error) {
        console.error(error);
        process.exit(1);
    }
    console.log(`Food delivery gRPC API listening on localhost:${port} (server reflection enabled)`);
});

function shutdown(): void {
    server.tryShutdown(() => {
        void shards.disconnect().then(() => process.exit(0));
    });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
