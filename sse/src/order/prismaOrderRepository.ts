import type { Order as OrderRow, Prisma } from '../../database/generated/prisma/client.js';
import type { Database } from '../../database/connection.js';
import { toOrderEvent } from '../event/prismaEventRepository.js';
import type { OrderRepository, OrderWrite } from './interface/orderRepository.js';
import { orderPayload, type NewOrder, type Order, type OrderStatus } from './orderTypes.js';

function toOrder(row: OrderRow): Order {
    return {
        id: row.id,
        customerId: row.customerId,
        courierId: row.courierId,
        items: row.items,
        deliveryAddress: row.deliveryAddress,
        status: row.status,
        createdAt: row.createdAt,
    };
}

export class PrismaOrderRepository implements OrderRepository {
    constructor(private readonly db: Database) {}

    async findById(id: number): Promise<Order | undefined> {
        const row = await this.db.order.findUnique({ where: { id } });
        return row ? toOrder(row) : undefined;
    }

    async create(order: NewOrder): Promise<OrderWrite> {
        return this.db.$transaction(async (tx) => {
            const row = await tx.order.create({
                data: {
                    customerId: order.customerId,
                    courierId: order.courierId,
                    items: order.items,
                    deliveryAddress: order.deliveryAddress,
                    status: 'PREPARING',
                },
            });
            const created = toOrder(row);
            const event = await tx.orderEvent.create({
                data: {
                    orderId: created.id,
                    eventType: 'ORDER',
                    payload: orderPayload(created) as Prisma.InputJsonValue,
                },
            });
            return { order: created, event: toOrderEvent(event) };
        });
    }

    async updateStatus(id: number, status: OrderStatus): Promise<OrderWrite> {
        return this.db.$transaction(async (tx) => {
            const row = await tx.order.update({
                where: { id },
                data: { status },
            });
            const updated = toOrder(row);
            const event = await tx.orderEvent.create({
                data: {
                    orderId: updated.id,
                    eventType: 'STATUS',
                    payload: {
                        orderId: updated.id,
                        status: updated.status,
                        courierId: updated.courierId,
                        changedAt: new Date().toISOString(),
                    } as Prisma.InputJsonValue,
                },
            });
            return { order: updated, event: toOrderEvent(event) };
        });
    }
}
