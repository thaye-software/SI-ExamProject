import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Prisma, ReportStatus } from '../../database/generated/prisma/client.js';
import type { Database } from '../../database/connection.js';
import { authenticationHook, requireAuth } from '../auth/authPlugin.js';
import type { TokenVerifier } from '../auth/tokenVerifier.js';
import { deletedMatchReportRepresentation, matchReportRepresentation } from '../representations.js';
import { badRequest, conflict, forbidden, notFound } from '../shared/errors.js';
import { pagedCollection } from '../shared/hateoas.js';
import { objectBody, pagination, parseId, text } from '../shared/validation.js';

const PATH = '/api/v1/match-reports';
const REPORT_INCLUDE = { referee: true, fixture: { include: { homeClub: true, awayClub: true } } } as const;
const STATUSES = new Set<ReportStatus>(['DRAFT', 'SUBMITTED']);

async function refereeFor(request: FastifyRequest, db: Database) {
    const auth = requireAuth(request);
    // The OAuth subject is the stable link between Keycloak and the local
    // referee row; user-controlled names are never used for authorization.
    const referee = await db.referee.findUnique({ where: { oauthSubject: auth.subject } });
    if (!referee) throw forbidden('The authenticated OAuth2 subject is not registered as a referee');
    return { referee, isAdmin: auth.roles.includes('league-admin') };
}

function reportStatus(value: unknown, required = false): ReportStatus | undefined {
    if (value == null || value === '') {
        if (required) throw badRequest('status is required', 'status');
        return undefined;
    }
    const status = String(value).toUpperCase() as ReportStatus;
    if (!STATUSES.has(status)) throw badRequest('status must be draft or submitted', 'status');
    return status;
}

function score(field: string, value: unknown): number {
    if (!Number.isInteger(value) || Number(value) < 0 || Number(value) > 99) {
        throw badRequest(`${field} must be an integer between 0 and 99`, field);
    }
    return Number(value);
}

function reportInput(bodyValue: unknown, requireStatus: boolean) {
    const body = objectBody(bodyValue);
    return {
        fixtureId: parseId('fixtureId', String(body.fixtureId ?? '')),
        homeScore: score('homeScore', body.homeScore),
        awayScore: score('awayScore', body.awayScore),
        summary: text('summary', body.summary, 1_000),
        ...(requireStatus ? { status: reportStatus(body.status, true)! } : {}),
    };
}

async function existingVisibleReport(id: number, request: FastifyRequest, db: Database) {
    const { referee, isAdmin } = await refereeFor(request, db);
    const report = await db.matchReport.findUnique({ where: { id }, include: REPORT_INCLUDE });
    // Hide other referees' reports instead of exposing which IDs exist.
    if (!report || (!isAdmin && report.refereeId !== referee.id)) throw notFound('Match report', id);
    return { report, referee, isAdmin };
}

async function requireReportableFixture(fixtureId: number, reportId: number | undefined, db: Database) {
    const fixture = await db.fixture.findUnique({ where: { id: fixtureId } });
    if (!fixture) throw notFound('Fixture', fixtureId);
    if (fixture.status !== 'COMPLETED') throw conflict('A match report can only be created for a completed fixture');
    const existing = await db.matchReport.findUnique({ where: { fixtureId }, select: { id: true } });
    if (existing && existing.id !== reportId) throw conflict(`Fixture ${fixtureId} already has a match report`);
}

export function registerMatchReportRoutes(app: FastifyInstance, db: Database, verifier: TokenVerifier): void {
    const authenticate = authenticationHook(verifier);

    app.get(PATH, { preHandler: authenticate }, async (request, reply) => {
        const query = (request.query ?? {}) as Record<string, unknown>;
        const page = pagination(query);
        const { referee, isAdmin } = await refereeFor(request, db);
        const status = reportStatus(query.status);
        // Non-admin referees can only query their own reports. Applying this in
        // the database predicate avoids fetching another user's private data.
        const where: Prisma.MatchReportWhereInput = {
            ...(!isAdmin ? { refereeId: referee.id } : {}),
            ...(status ? { status } : {}),
            ...(page.q
                ? {
                      OR: [
                          { summary: { contains: page.q, mode: 'insensitive' } },
                          { fixture: { homeClub: { name: { contains: page.q, mode: 'insensitive' } } } },
                          { fixture: { awayClub: { name: { contains: page.q, mode: 'insensitive' } } } },
                      ],
                  }
                : {}),
        };
        const [total, reports] = await db.$transaction([
            db.matchReport.count({ where }),
            db.matchReport.findMany({
                where,
                include: REPORT_INCLUDE,
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                skip: (page.page - 1) * page.size,
                take: page.size,
            }),
        ]);
        reply.header('Cache-Control', 'private, no-store');
        return pagedCollection('matchReports', PATH, page, total, reports.map(matchReportRepresentation), {
            ...(status ? { status: status.toLowerCase() } : {}),
        });
    });

    app.get<{ Params: { id: string } }>(`${PATH}/:id`, { preHandler: authenticate }, async (request, reply) => {
        const id = parseId('id', request.params.id);
        const { report } = await existingVisibleReport(id, request, db);
        reply.header('Cache-Control', 'private, no-store');
        return matchReportRepresentation(report);
    });

    app.post(PATH, { preHandler: authenticate }, async (request, reply) => {
        const input = reportInput(request.body, false);
        const { referee } = await refereeFor(request, db);
        await requireReportableFixture(input.fixtureId, undefined, db);
        const created = await db.matchReport.create({
            data: { ...input, refereeId: referee.id, status: 'DRAFT' },
            include: REPORT_INCLUDE,
        });
        return reply
            .code(201)
            .header('Location', `${PATH}/${created.id}`)
            .header('Cache-Control', 'no-store')
            .send(matchReportRepresentation(created));
    });

    app.put<{ Params: { id: string } }>(`${PATH}/:id`, { preHandler: authenticate }, async (request, reply) => {
        const id = parseId('id', request.params.id);
        const input = reportInput(request.body, true);
        const { report } = await existingVisibleReport(id, request, db);
        if (report.status !== 'DRAFT') throw conflict('A submitted match report is immutable');
        await requireReportableFixture(input.fixtureId, id, db);
        const updated = await db.matchReport.update({
            where: { id },
            data: input,
            include: REPORT_INCLUDE,
        });
        reply.header('Cache-Control', 'no-store');
        return matchReportRepresentation(updated);
    });

    app.delete<{ Params: { id: string } }>(`${PATH}/:id`, { preHandler: authenticate }, async (request, reply) => {
        const id = parseId('id', request.params.id);
        const { report } = await existingVisibleReport(id, request, db);
        if (report.status !== 'DRAFT') throw conflict('A submitted match report cannot be deleted');
        await db.matchReport.delete({ where: { id } });
        reply.header('Cache-Control', 'no-store');
        return deletedMatchReportRepresentation(report.fixtureId);
    });
}
