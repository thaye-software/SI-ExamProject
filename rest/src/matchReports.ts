import type { FastifyReply, FastifyRequest } from 'fastify';

import { db } from '../database/connection.js';
import type { Prisma } from '../database/generated/prisma/client.js';
import { readBody, readId, readOptionalChoice, readPage, readPathId, readQuery, readText } from './input.js';
import { badRequest, conflict, forbidden, notFound, pagedCollection } from './replies.js';
import { authenticate, type User } from './tokens.js';

const withDetails = { referee: true, fixture: { include: { homeClub: true, awayClub: true } } } as const;
type ReportWithDetails = Prisma.MatchReportGetPayload<{ include: typeof withDetails }>;

// GET /match-reports?q=&page=&size=&status=
export async function listMatchReports(request: FastifyRequest, reply: FastifyReply) {
    const user = await authenticate(request);
    const { page, size, q } = readPage(request);
    const referee = await findReferee(user);
    const status = readStatus(readQuery(request).status);

    // Admins see every report, other referees only their own. An empty search text matches everything.
    const search = { contains: q, mode: 'insensitive' } as const;
    const where: Prisma.MatchReportWhereInput = {
        ...(user.isAdmin ? {} : { refereeId: referee.id }),
        status,
        OR: [
            { summary: search },
            { fixture: { homeClub: { name: search } } },
            { fixture: { awayClub: { name: search } } },
        ],
    };
    const [total, reports] = await db.$transaction([
        db.matchReport.count({ where }),
        db.matchReport.findMany({
            where,
            include: withDetails,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip: (page - 1) * size,
            take: size,
        }),
    ]);

    reply.header('Cache-Control', 'private, no-store');
    const filters = { page, size, q, status: status?.toLowerCase() };
    return pagedCollection('/api/v1/match-reports', filters, total, { matchReports: reports.map(toJson) });
}

// GET /match-reports/{id}
export async function getMatchReport(request: FastifyRequest, reply: FastifyReply) {
    const user = await authenticate(request);
    const report = await findReport(readPathId(request), user);

    reply.header('Cache-Control', 'private, no-store');
    return toJson(report);
}

// POST /match-reports
export async function createMatchReport(request: FastifyRequest, reply: FastifyReply) {
    const user = await authenticate(request);
    const input = readReport(request);
    const referee = await findReferee(user);
    await requireReportableFixture(input.fixtureId);

    const report = await db.matchReport.create({
        data: { ...input, refereeId: referee.id, status: 'DRAFT' },
        include: withDetails,
    });

    reply.code(201);
    reply.header('Location', `/api/v1/match-reports/${report.id}`);
    reply.header('Cache-Control', 'no-store');
    return toJson(report);
}

// PUT /match-reports/{id} replaces a draft. Setting the status to submitted makes it final.
export async function replaceMatchReport(request: FastifyRequest, reply: FastifyReply) {
    const user = await authenticate(request);
    const id = readPathId(request);
    const input = readReport(request);
    const status = readStatus(readBody(request).status);
    if (!status) throw badRequest('status is required', 'status');

    const report = await findReport(id, user);
    if (report.status !== 'DRAFT') throw conflict('A submitted match report is immutable');
    await requireReportableFixture(input.fixtureId, id);

    const updated = await db.matchReport.update({ where: { id }, data: { ...input, status }, include: withDetails });

    reply.header('Cache-Control', 'no-store');
    return toJson(updated);
}

// DELETE /match-reports/{id}
export async function deleteMatchReport(request: FastifyRequest, reply: FastifyReply) {
    const user = await authenticate(request);
    const report = await findReport(readPathId(request), user);
    if (report.status !== 'DRAFT') throw conflict('A submitted match report cannot be deleted');

    await db.matchReport.delete({ where: { id: report.id } });

    reply.header('Cache-Control', 'no-store');
    return {
        _links: {
            collection: { href: '/api/v1/match-reports?page=1&size=10' },
            fixture: { href: `/api/v1/fixtures/${report.fixtureId}` },
        },
    };
}

// The user id in the token is what links a Keycloak user to a referee. A name could be changed by the user.
async function findReferee(user: User) {
    const referee = await db.referee.findUnique({ where: { oauthSubject: user.id } });
    if (!referee) throw forbidden('The authenticated OAuth2 subject is not registered as a referee');
    return referee;
}

// Another referee's report gives the same 404 as a missing one, so nobody can find out which ids exist.
async function findReport(id: number, user: User): Promise<ReportWithDetails> {
    const referee = await findReferee(user);
    const report = await db.matchReport.findUnique({ where: { id }, include: withDetails });
    if (!report || (report.refereeId !== referee.id && !user.isAdmin)) throw notFound(`Match report ${id}`);
    return report;
}

// A fixture can have one report, and only after the match has been played.
async function requireReportableFixture(fixtureId: number, ownReportId?: number): Promise<void> {
    const fixture = await db.fixture.findUnique({ where: { id: fixtureId }, include: { matchReport: true } });
    if (!fixture) throw notFound(`Fixture ${fixtureId}`);
    if (fixture.status !== 'COMPLETED') throw conflict('A match report can only be created for a completed fixture');
    if (fixture.matchReport && fixture.matchReport.id !== ownReportId) {
        throw conflict(`Fixture ${fixtureId} already has a match report`);
    }
}

function readReport(request: FastifyRequest) {
    const body = readBody(request);
    return {
        fixtureId: readId('fixtureId', body.fixtureId),
        homeScore: readScore('homeScore', body.homeScore),
        awayScore: readScore('awayScore', body.awayScore),
        summary: readText('summary', body.summary, 1_000),
    };
}

function readScore(field: string, value: unknown): number {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 99) {
        throw badRequest(`${field} must be an integer between 0 and 99`, field);
    }
    return value;
}

function readStatus(value: unknown) {
    return readOptionalChoice('status', value, ['DRAFT', 'SUBMITTED'], 'must be draft or submitted');
}

function toJson(report: ReportWithDetails) {
    const { referee, fixture } = report;
    const self = `/api/v1/match-reports/${report.id}`;
    return {
        id: report.id,
        homeScore: report.homeScore,
        awayScore: report.awayScore,
        summary: report.summary,
        status: report.status.toLowerCase(),
        createdAt: report.createdAt,
        updatedAt: report.updatedAt,
        referee: { id: referee.id, displayName: referee.displayName },
        fixture: {
            id: fixture.id,
            kickoffAt: fixture.kickoffAt,
            homeClub: { id: fixture.homeClub.id, name: fixture.homeClub.name },
            awayClub: { id: fixture.awayClub.id, name: fixture.awayClub.name },
        },
        _links: {
            self: { href: self },
            collection: { href: '/api/v1/match-reports?page=1&size=10' },
            fixture: { href: `/api/v1/fixtures/${fixture.id}` },
            homeClub: { href: `/api/v1/clubs/${fixture.homeClubId}` },
            awayClub: { href: `/api/v1/clubs/${fixture.awayClubId}` },
            // A submitted report is final, so only a draft has these.
            ...(report.status === 'DRAFT' && {
                update: { href: self, method: 'PUT' },
                delete: { href: self, method: 'DELETE' },
            }),
        },
    };
}
