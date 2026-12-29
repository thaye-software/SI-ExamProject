import 'dotenv/config';

import path from 'node:path';

import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { ReflectionService } from '@grpc/reflection';

import { disconnectShards } from '../database/shards.js';
import { chat } from './chat.js';
import { toRpcError } from './errors.js';
import {
    type ChatServiceServer,
    ChatServiceService,
    type OrderServiceServer,
    OrderServiceService,
} from './generated/fooddelivery/v1/food_delivery.js';
import { placeOrder } from './orders.js';
import { requireAllowedOrigin } from './originCheck.js';
import { withReflectionDependencies } from './reflection.js';

const PORT = Number(process.env.GRPC_PORT) || 50051;

// Unary: one request in, one response or error out.
const orderService: OrderServiceServer = {
    placeOrder: (call, callback) => {
        placeOrder(call.request).then(
            (response) => callback(null, response),
            (error: unknown) => callback(toRpcError(error)),
        );
    },
};

// Bidirectional stream: chat() reads and writes on the call until the client is done.
const chatService: ChatServiceServer = {
    chat: (call) => {
        chat(call).then(
            () => call.end(),
            (error: unknown) => {
                // A client that hung up also ends chat() with an error, but there is nobody left to tell.
                if (!call.cancelled) {
                    call.emit('error', toRpcError(error));
                }
            },
        );
    },
};

const server = new grpc.Server({ interceptors: [requireAllowedOrigin] });
server.addService(OrderServiceService, orderService);
server.addService(ChatServiceService, chatService);

// Reflection lets Postman and grpcurl ask the server which methods and messages it has.
const protos = protoLoader.loadSync(
    ['fooddelivery/v1/food_delivery.proto', 'google/rpc/status.proto', 'google/rpc/error_details.proto'],
    { includeDirs: [path.join(import.meta.dirname, '..', 'proto')] },
);
new ReflectionService(withReflectionDependencies(protos)).addToServer(server);

server.bindAsync(`0.0.0.0:${PORT}`, grpc.ServerCredentials.createInsecure(), (error, port) => {
    if (error) {
        console.error(error);
        process.exit(1);
    }
    console.log(`Food delivery gRPC API listening on localhost:${port} (server reflection enabled)`);
});

function shutDown(): void {
    server.tryShutdown(async () => {
        await disconnectShards();
        process.exit(0);
    });
}

process.on('SIGINT', shutDown);
process.on('SIGTERM', shutDown);
