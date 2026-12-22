import type { Club, Fixture, MatchReport, Referee } from '../database/generated/prisma/client.js';
import { link } from './shared/hateoas.js';

const API = '/api/v1';

export function clubRepresentation(club: Club): Record<string, unknown> {
    return {
        id: club.id,
        name: club.name,
        city: club.city,
        homeGround: club.homeGround,
        _links: {
            self: link(`${API}/clubs/${club.id}`),
            fixtures: link(`${API}/fixtures?page=1&size=10&clubId=${club.id}`),
        },
    };
}

export type FixtureWithClubsAndReport = Fixture & {
    homeClub: Club;
    awayClub: Club;
    matchReport: { id: number } | null;
};

export function fixtureRepresentation(fixture: FixtureWithClubsAndReport): Record<string, unknown> {
    return {
        id: fixture.id,
        kickoffAt: fixture.kickoffAt.toISOString(),
        venue: fixture.venue,
        status: fixture.status.toLowerCase(),
        homeClub: { id: fixture.homeClub.id, name: fixture.homeClub.name },
        awayClub: { id: fixture.awayClub.id, name: fixture.awayClub.name },
        _links: {
            self: link(`${API}/fixtures/${fixture.id}`),
            homeClub: link(`${API}/clubs/${fixture.homeClubId}`),
            awayClub: link(`${API}/clubs/${fixture.awayClubId}`),
            // These links are contextual: the client sees the next legal
            // transition instead of having to reproduce the business rules.
            ...(fixture.matchReport
                ? { matchReport: link(`${API}/match-reports/${fixture.matchReport.id}`) }
                : fixture.status === 'COMPLETED'
                  ? { createMatchReport: link(`${API}/match-reports`, 'POST') }
                  : {}),
        },
    };
}

export type MatchReportWithRelations = MatchReport & {
    referee: Referee;
    fixture: Fixture & { homeClub: Club; awayClub: Club };
};

export function matchReportRepresentation(report: MatchReportWithRelations): Record<string, unknown> {
    // Submitted reports are immutable, so only drafts advertise PUT and DELETE.
    const mutable = report.status === 'DRAFT';
    return {
        id: report.id,
        homeScore: report.homeScore,
        awayScore: report.awayScore,
        summary: report.summary,
        status: report.status.toLowerCase(),
        createdAt: report.createdAt.toISOString(),
        updatedAt: report.updatedAt.toISOString(),
        referee: { id: report.referee.id, displayName: report.referee.displayName },
        fixture: {
            id: report.fixture.id,
            kickoffAt: report.fixture.kickoffAt.toISOString(),
            homeClub: { id: report.fixture.homeClub.id, name: report.fixture.homeClub.name },
            awayClub: { id: report.fixture.awayClub.id, name: report.fixture.awayClub.name },
        },
        _links: {
            self: link(`${API}/match-reports/${report.id}`),
            collection: link(`${API}/match-reports?page=1&size=10`),
            fixture: link(`${API}/fixtures/${report.fixtureId}`),
            homeClub: link(`${API}/clubs/${report.fixture.homeClubId}`),
            awayClub: link(`${API}/clubs/${report.fixture.awayClubId}`),
            ...(mutable
                ? {
                      update: link(`${API}/match-reports/${report.id}`, 'PUT'),
                      delete: link(`${API}/match-reports/${report.id}`, 'DELETE'),
                  }
                : {}),
        },
    };
}

