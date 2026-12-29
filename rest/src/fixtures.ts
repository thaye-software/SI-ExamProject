import type { FastifyReply, FastifyRequest } from 'fastify';

import { db } from '../database/connection.js';
import type { Prisma } from '../database/generated/prisma/client.js';
import { readId, readOptionalChoice, readPage, readPathId, readQuery } from './input.js';
import { notFound, pagedCollection } from './replies.js';

const withDetails = { homeClub: true, awayClub: true, matchReport: { select: { id: true } } } as const;
type FixtureWithDetails = Prisma.FixtureGetPayload<{ include: typeof withDetails }>;

// GET /fixtures?q=&page=&size=&clubId=&status=
export async function listFixtures(request: FastifyRequest, reply: FastifyReply) {
    const query = readQuery(request);
    const { page, size, q } = readPage(request);
    const clubId = query.clubId ? readId('clubId', query.clubId) : undefined;
    const status = readOptionalChoice(
        'status',
        query.status,
        ['SCHEDULED', 'COMPLETED', 'CANCELLED'],
        'must be scheduled, completed or cancelled',
    );

    // Prisma leaves out a filter that is undefined. An empty search text matches everything.
    const search = { contains: q, mode: 'insensitive' } as const;
    const where: Prisma.FixtureWhereInput = {
        status,
        OR: clubId ? [{ homeClubId: clubId }, { awayClubId: clubId }] : undefined,
        AND: { OR: [{ venue: search }, { homeClub: { name: search } }, { awayClub: { name: search } }] },
    };
    const [total, fixtures] = await db.$transaction([
        db.fixture.count({ where }),
        db.fixture.findMany({
            where,
            include: withDetails,
            orderBy: [{ kickoffAt: 'asc' }, { id: 'asc' }],
            skip: (page - 1) * size,
            take: size,
        }),
    ]);

    reply.header('Cache-Control', 'public, max-age=30');
    const filters = { page, size, q, clubId, status: status?.toLowerCase() };
    return pagedCollection('/api/v1/fixtures', filters, total, { fixtures: fixtures.map(toJson) });
}

// GET /fixtures/{id}
export async function getFixture(request: FastifyRequest, reply: FastifyReply) {
    const id = readPathId(request);
    const fixture = await db.fixture.findUnique({ where: { id }, include: withDetails });
    if (!fixture) throw notFound(`Fixture ${id}`);

    reply.header('Cache-Control', 'public, max-age=30');
    return toJson(fixture);
}

function toJson(fixture: FixtureWithDetails) {
    // The links tell the client what it can do next, so it doesn't have to know the rules: read the
    // report if there is one, or create it once the match has been played.
    const reportLinks = fixture.matchReport
        ? { matchReport: { href: `/api/v1/match-reports/${fixture.matchReport.id}` } }
        : fixture.status === 'COMPLETED' && { createMatchReport: { href: '/api/v1/match-reports', method: 'POST' } };

    return {
        id: fixture.id,
        kickoffAt: fixture.kickoffAt,
        venue: fixture.venue,
        status: fixture.status.toLowerCase(),
        homeClub: { id: fixture.homeClub.id, name: fixture.homeClub.name },
        awayClub: { id: fixture.awayClub.id, name: fixture.awayClub.name },
        _links: {
            self: { href: `/api/v1/fixtures/${fixture.id}` },
            homeClub: { href: `/api/v1/clubs/${fixture.homeClubId}` },
            awayClub: { href: `/api/v1/clubs/${fixture.awayClubId}` },
            ...reportLinks,
        },
    };
}
