import 'dotenv/config';

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { ReflectionService } from '@grpc/reflection';

import { connectShards } from '../database/shards.js';
import { ChatController } from './chat/chatController.js';
import { ChatServiceImpl } from './chat/chatServiceImpl.js';
import { InMemoryChatRoom } from './chat/inMemoryChatRoom.js';
import { PrismaChatRepository } from './chat/prismaChatRepository.js';
import { PrismaCourierRepository } from './courier/prismaCourierRepository.js';
import { PrismaCustomerRepository } from './customer/prismaCustomerRepository.js';
import { ChatServiceService, OrderServiceService } from './generated/fooddelivery/v1/food_delivery.js';
import { OrderController } from './order/orderController.js';
import { OrderServiceImpl } from './order/orderServiceImpl.js';
import { PrismaOrderRepository } from './order/prismaOrderRepository.js';
import { rejectBrowserCalls } from './shared/browserCallGuard.js';

const PROTO_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'proto');
const PORT = Number(process.env.GRPC_PORT) || 50051;

const shards = connectShards();

const customerRepository = new PrismaCustomerRepository(shards);
const courierRepository = new PrismaCourierRepository(shards);
const orderRepository = new PrismaOrderRepository(shards);
const chatRepository = new PrismaChatRepository(shards);
const chatRoom = new InMemoryChatRoom();

const orderService = new OrderServiceImpl(orderRepository, customerRepository, courierRepository);
const chatService = new ChatServiceImpl(chatRepository, orderRepository, chatRoom);

const server = new grpc.Server({ interceptors: [rejectBrowserCalls] });
server.addService(OrderServiceService, new OrderController(orderService).handlers);
server.addService(ChatServiceService, new ChatController(chatService).handlers);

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
