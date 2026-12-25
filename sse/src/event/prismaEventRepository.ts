import type { OrderEvent as OrderEventRow, Prisma } from '../../database/generated/prisma/client.js';
import type { Database } from '../../database/connection.js';
import type { NewOrderEvent, OrderEvent } from './eventTypes.js';
import type { EventRepository } from './interface/eventRepository.js';

export function toOrderEvent(row: OrderEventRow): OrderEvent {
    return {
        id: row.id,
        orderId: row.orderId,
        eventType: row.eventType,
        payload: row.payload as Record<string, unknown>,
        createdAt: row.createdAt,
    };
}

export class PrismaEventRepository implements EventRepository {
    constructor(private readonly db: Database) {}

    async append(event: NewOrderEvent): Promise<OrderEvent> {
        return toOrderEvent(
            await this.db.orderEvent.create({
                data: {
                    orderId: event.orderId,
                    eventType: event.eventType,
                    payload: event.payload as Prisma.InputJsonValue,
                },
            }),
        );
    }

    async findAfter(orderId: number, lastEventId: number): Promise<OrderEvent[]> {
        const rows = await this.db.orderEvent.findMany({
            where: { orderId, id: { gt: lastEventId } },
            orderBy: { id: 'asc' },
        });
        return rows.map(toOrderEvent);
    }

    async latestId(orderId: number): Promise<number> {
        const row = await this.db.orderEvent.findFirst({
            where: { orderId },
            orderBy: { id: 'desc' },
            select: { id: true },
        });
        return row?.id ?? 0;
    }
}
