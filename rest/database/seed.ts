import 'dotenv/config';

import { connectDatabase } from './connection.js';

const db = connectDatabase();
const at = (iso: string) => new Date(`${iso}:00Z`);

async function main(): Promise<void> {
    if (process.argv.includes('--if-empty') && (await db.club.count()) > 0) {
        console.log('Database already has data; skipping seed');
        return;
    }

    await db.$executeRaw`TRUNCATE match_report, referee, fixture, club RESTART IDENTITY CASCADE`;

    await db.club.createMany({
        data: [
            { id: 1, name: 'Nørrebro United', city: 'København', homeGround: 'Mimersparken' },
            { id: 2, name: 'Amager Athletic', city: 'København', homeGround: 'Sundby Idrætspark' },
            { id: 3, name: 'Aarhus Harbour FC', city: 'Aarhus', homeGround: 'Ceres Park 2' },
            { id: 4, name: 'Odense Rovers', city: 'Odense', homeGround: 'Marienlystcentret' },
            { id: 5, name: 'Aalborg Northside', city: 'Aalborg', homeGround: 'Skalborg Stadion' },
        ],
    });

    await db.fixture.createMany({
        data: [
            { id: 1, homeClubId: 1, awayClubId: 2, kickoffAt: at('2027-01-10T13:00'), venue: 'Mimersparken', status: 'COMPLETED' },
            { id: 2, homeClubId: 3, awayClubId: 4, kickoffAt: at('2027-01-17T14:00'), venue: 'Ceres Park 2', status: 'COMPLETED' },
            { id: 3, homeClubId: 5, awayClubId: 1, kickoffAt: at('2027-01-24T12:30'), venue: 'Skalborg Stadion', status: 'SCHEDULED' },
            { id: 4, homeClubId: 2, awayClubId: 3, kickoffAt: at('2027-01-31T15:00'), venue: 'Sundby Idrætspark', status: 'SCHEDULED' },
            { id: 5, homeClubId: 4, awayClubId: 5, kickoffAt: at('2026-12-12T14:30'), venue: 'Marienlystcentret', status: 'COMPLETED' },
        ],
    });

    // Subjects match the fixed Keycloak user IDs in auth/realm-export.json.
    await db.referee.createMany({
        data: [
            { id: 1, oauthSubject: '11111111-1111-4111-8111-111111111111', displayName: 'Alice Jensen' },
            { id: 2, oauthSubject: '22222222-2222-4222-8222-222222222222', displayName: 'Bob Nielsen' },
        ],
    });

    await db.matchReport.createMany({
        data: [
            { id: 1, fixtureId: 1, refereeId: 1, homeScore: 2, awayScore: 1, summary: 'Competitive match decided by a late counterattack.', status: 'DRAFT' },
            { id: 2, fixtureId: 2, refereeId: 2, homeScore: 0, awayScore: 0, summary: 'Even match with strong defending from both clubs.', status: 'SUBMITTED' },
        ],
    });

    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('club', 'id'), (SELECT MAX(id) FROM club))`;
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('fixture', 'id'), (SELECT MAX(id) FROM fixture))`;
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('referee', 'id'), (SELECT MAX(id) FROM referee))`;
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('match_report', 'id'), (SELECT MAX(id) FROM match_report))`;

    console.log('Seeded 5 clubs, 5 fixtures, 2 OAuth referees and 2 match reports');
}

main()
    .catch((error: unknown) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
