import type { handleUnaryCall, Metadata } from '@grpc/grpc-js';

import type { ChatMessage as ChatMessageRow } from '../database/generated/prisma/client.js';
import type { ShardRouter } from '../database/shards.js';
import { ChatRoom } from './chatRoom.js';
import { failedPrecondition, notFound, permissionDenied, resourceName, toGrpcError } from './errors.js';
import {
    type ChatMessage,
    type ChatRequest,
    ChatRole,
    type ChatServiceServer,
    type OrderServiceServer,
    type PlaceOrderRequest,
    type PlaceOrderResponse,
} from './generated/fooddelivery/v1/food_delivery.js';
import { RequestValidator } from './validation.js';

// The implementation of each service in food_delivery.proto: one handler per
// rpc, typed by the interfaces ts-proto generates from the .proto file.

/**
 * grpc-js calls a unary handler as `(call, callback)`. This lets the handler be
 * an async function from request to response instead: a returned response is
 * sent as the reply, and a thrown error becomes the call's gRPC status.
 */
function unary<Request, Response>(handler: (request: Request) => Promise<Response>): handleUnaryCall<Request, Response> {
    return (call, callback) => {
        handler(call.request).then(
            (response) => callback(null, response),
            (error: unknown) => callback(toGrpcError(error)),
        );
    };
}

// ---------------------------------------------------------------------------
// OrderService
// ---------------------------------------------------------------------------

const MAX_ITEMS = 20;

export function orderService(shards: ShardRouter): OrderServiceServer {
    return {
        // Unary: one request in, one response out.
        placeOrder: unary(async (request: PlaceOrderRequest): Promise<PlaceOrderResponse> => {
            const validator = new RequestValidator()
                .positiveId('customer_id', request.customerId)
                .text('delivery_address', request.deliveryAddress, 255);
            if (request.items.length === 0) {
                validator.add('items', 'must contain at least one item');
            } else if (request.items.length > MAX_ITEMS) {
                validator.add('items', `must contain at most ${MAX_ITEMS} items`);
            }
            request.items.forEach((item, index) => validator.text(`items[${index}]`, item, 100));
            validator.throwIfInvalid();

            // A customer and all their orders live on the customer's shard.
            const db = shards.forCustomer(request.customerId);
            const customer = await db.customer.findUnique({ where: { id: request.customerId } });
            if (!customer) {
                throw notFound('Customer', request.customerId);
            }

            const courier = await courierWithFewestOrders(shards);
            if (!courier) {
                throw failedPrecondition('NO_COURIER_AVAILABLE', 'couriers', 'There are no couriers to deliver the order');
            }

            const order = await db.order.create({
                data: {
                    customerId: customer.id,
                    courierId: courier.id,
                    items: request.items.map((item) => item.trim()),
                    deliveryAddress: request.deliveryAddress.trim(),
                },
            });
            return { order };
        }),
    };
}

// Every shard has a copy of every courier, so each shard returns the same
// couriers in the same order, each with its order count on that shard.
// Adding the counts up gives each courier's total.
async function courierWithFewestOrders(shards: ShardRouter): Promise<{ id: number } | undefined> {
    const perShard = await Promise.all(
        shards.all.map((db) => db.courier.findMany({ orderBy: { id: 'asc' }, include: { _count: { select: { orders: true } } } })),
    );
    const couriers = perShard[0].map((courier, index) => ({
        id: courier.id,
        orders: perShard.reduce((sum, shard) => sum + shard[index]._count.orders, 0),
    }));
    // sort is stable, so a tie goes to the lowest id.
    return couriers.sort((a, b) => a.orders - b.orders)[0];
}

// ---------------------------------------------------------------------------
// ChatService
// ---------------------------------------------------------------------------

type Role = ChatMessageRow['role'];

/** Who opened a Chat stream, read from its metadata. */
type Participant = { orderId: number; role: Role; participantId: number };

const METADATA_ROLES = new Map<string, Role>([
    ['customer', 'CUSTOMER'],
    ['courier', 'COURIER'],
]);

const PROTO_ROLES: Record<Role, ChatRole> = {
    CUSTOMER: ChatRole.CHAT_ROLE_CUSTOMER,
    COURIER: ChatRole.CHAT_ROLE_COURIER,
};

function toProtoMessage(row: ChatMessageRow): ChatMessage {
    return { ...row, role: PROTO_ROLES[row.role] };
}

function readMetadata(metadata: Metadata, key: string): string {
    const value = metadata.get(key)[0];
    return typeof value === 'string' ? value.trim() : '';
}

function readId(validator: RequestValidator, metadata: Metadata, key: string): number {
    const value = readMetadata(metadata, key);
    if (value === '') {
        validator.add(`metadata.${key}`, 'is required');
        return 0;
    }
    const id = Number(value);
    validator.positiveId(`metadata.${key}`, id);
    return id;
}

/** The chat a stream joins belongs to the whole stream, so it is sent as metadata, not in a message. */
function participantFromMetadata(metadata: Metadata): Participant {
    const validator = new RequestValidator();
    const orderId = readId(validator, metadata, 'order-id');
    const participantId = readId(validator, metadata, 'participant-id');
    const roleValue = readMetadata(metadata, 'role').toLowerCase();
    const role = METADATA_ROLES.get(roleValue);
    if (!role) {
        validator.add('metadata.role', roleValue === '' ? 'is required' : 'must be customer or courier');
    }
    validator.throwIfInvalid();
    return { orderId, role: role!, participantId };
}

export function chatService(shards: ShardRouter): ChatServiceServer {
    const room = new ChatRoom();

    return {
        // Bidirectional streaming: `call` is a duplex stream. The handler reads
        // client messages from it ('data') and writes server messages to it
        // (call.write) for as long as both sides keep it open.
        chat: (call) => {
            let participant: Participant | undefined;
            let leave = () => {};
            let closed = false;
            let historySent = false;
            // Messages published while the history was being loaded and sent.
            const early: ChatMessageRow[] = [];

            const deliver = (message: ChatMessageRow) => {
                if (closed) {
                    return;
                }
                if (!historySent) {
                    early.push(message);
                    return;
                }
                call.write({ payload: { $case: 'message', message: toProtoMessage(message) } });
            };

            const close = (finish: () => void) => {
                if (closed) {
                    return;
                }
                closed = true;
                leave();
                finish();
            };

            // Stream events run one at a time, in the order they arrived, so
            // messages are saved in the order they were sent. The first error
            // ends the stream with that error's gRPC status.
            let queue = Promise.resolve();
            const enqueue = (task: () => Promise<void>) => {
                queue = queue
                    .then(() => (closed ? undefined : task()))
                    .catch((error: unknown) => close(() => call.emit('error', toGrpcError(error))));
            };

            // Opening the stream joins the chat: check the participant, then
            // send the history, then relay every new message.
            enqueue(async () => {
                const joining = participantFromMetadata(call.metadata);
                const db = shards.forOrder(joining.orderId);

                const order = await db.order.findUnique({ where: { id: joining.orderId } });
                if (!order) {
                    throw notFound('Order', joining.orderId);
                }
                const ownerId = joining.role === 'CUSTOMER' ? order.customerId : order.courierId;
                if (ownerId !== joining.participantId) {
                    const who = joining.role === 'CUSTOMER' ? 'Customer' : 'Courier';
                    throw permissionDenied('NOT_A_CHAT_PARTICIPANT', `${who} ${joining.participantId} is not part of order ${order.id}`, {
                        order: resourceName('Order', order.id),
                        role: joining.role,
                    });
                }
                if (closed) {
                    return;
                }

                // Subscribe before loading the history, so no message sent in
                // between is lost. One that is in both arrives early and is
                // skipped below.
                leave = room.subscribe(order.id, deliver);
                participant = joining;
                const history = await db.chatMessage.findMany({ where: { orderId: order.id }, orderBy: [{ sentAt: 'asc' }, { id: 'asc' }] });
                if (closed) {
                    return;
                }

                call.write({ payload: { $case: 'history', history: { messages: history.map(toProtoMessage) } } });
                historySent = true;
                const lastHistoryId = history.at(-1)?.id ?? 0;
                early.filter((message) => message.id > lastHistoryId).forEach(deliver);
            });

            // Each client message is one chat message: save it, then publish it
            // to every stream in the order's chat, this one included.
            call.on('data', (request: ChatRequest) =>
                enqueue(async () => {
                    // Tasks only run while the stream is open, and a failed join closes it.
                    const { orderId, role, participantId } = participant!;
                    new RequestValidator().text('text', request.text, 500).throwIfInvalid();
                    const message = await shards.forOrder(orderId).chatMessage.create({
                        data: { orderId, role, senderId: participantId, text: request.text.trim() },
                    });
                    room.publish(message);
                }),
            );

            // The client finished sending: end the server's side too, which sends status OK.
            call.on('end', () => enqueue(async () => close(() => call.end())));
            call.on('cancelled', () => close(() => undefined));
        },
    };
}
