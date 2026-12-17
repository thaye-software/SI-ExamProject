import type { FastifyInstance } from 'fastify';
import type { FixtureStatus, Prisma } from '../../database/generated/prisma/client.js';
import type { Database } from '../../database/connection.js';
import { fixtureRepresentation } from '../representations.js';
import { badRequest, notFound } from '../shared/errors.js';
import { pagedCollection } from '../shared/hateoas.js';
import { pagination, parseId } from '../shared/validation.js';

const PATH = '/api/v1/fixtures';
const STATUSES = new Set<FixtureStatus>(['SCHEDULED', 'COMPLETED', 'CANCELLED']);

function parseStatus(value: unknown): FixtureStatus | undefined {
    if (value == null || value === '') return undefined;
    const status = String(value).toUpperCase() as FixtureStatus;
    if (!STATUSES.has(status)) throw badRequest('status must be scheduled, completed or cancelled', 'status');
    return status;
}

export function registerFixtureRoutes(app: FastifyInstance, db: Database): void {
    app.get(PATH, async (request, reply) => {
        const query = (request.query ?? {}) as Record<string, unknown>;
        const page = pagination(query);
        const clubId = query.clubId == null || query.clubId === '' ? undefined : parseId('clubId', String(query.clubId));
        const status = parseStatus(query.status);
        const where: Prisma.FixtureWhereInput = {
            ...(clubId ? { OR: [{ homeClubId: clubId }, { awayClubId: clubId }] } : {}),
            ...(status ? { status } : {}),
            ...(page.q
                ? {
                      AND: {
                          OR: [
                              { venue: { contains: page.q, mode: 'insensitive' } },
                              { homeClub: { name: { contains: page.q, mode: 'insensitive' } } },
                              { awayClub: { name: { contains: page.q, mode: 'insensitive' } } },
                          ],
                      },
                  }
                : {}),
        };
        const [total, fixtures] = await db.$transaction([
            db.fixture.count({ where }),
            db.fixture.findMany({
                where,
                include: { homeClub: true, awayClub: true, matchReport: { select: { id: true } } },
                orderBy: [{ kickoffAt: 'asc' }, { id: 'asc' }],
                skip: (page.page - 1) * page.size,
                take: page.size,
            }),
        ]);
        reply.header('Cache-Control', 'public, max-age=30');
        return pagedCollection('fixtures', PATH, page, total, fixtures.map(fixtureRepresentation), {
            ...(clubId ? { clubId: String(clubId) } : {}),
            ...(status ? { status: status.toLowerCase() } : {}),
        });
    });

    app.get<{ Params: { id: string } }>(`${PATH}/:id`, async (request, reply) => {
        const id = parseId('id', request.params.id);
        const fixture = await db.fixture.findUnique({
            where: { id },
            include: { homeClub: true, awayClub: true, matchReport: { select: { id: true } } },
        });
        if (!fixture) throw notFound('Fixture', id);
        reply.header('Cache-Control', 'public, max-age=30');
        return fixtureRepresentation(fixture);
    });
}

