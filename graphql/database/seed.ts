import 'dotenv/config';

import { hashPassword } from '../src/auth.js';
import { connectDatabase } from './connection.js';

const db = connectDatabase();

const at = (iso: string) => new Date(`${iso}:00Z`);

async function main(): Promise<void> {
    if (process.argv.includes('--if-empty') && (await db.festival.count()) > 0) {
        console.log('Database already has data; skipping seed');
        return;
    }

    await db.$executeRaw`TRUNCATE schedule_entry, session, "user", performance, artist, stage, festival RESTART IDENTITY CASCADE`;

    await db.festival.createMany({
        data: [
            { id: 1, name: 'Harbour Sound', city: 'København', startDate: at('2027-06-24T00:00'), endDate: at('2027-06-27T00:00') },
            { id: 2, name: 'Forest Beats', city: 'Aarhus', startDate: at('2027-08-12T00:00'), endDate: at('2027-08-14T00:00') },
        ],
    });

    await db.stage.createMany({
        data: [
            { id: 1, festivalId: 1, name: 'Dock Stage' },
            { id: 2, festivalId: 1, name: 'Warehouse Tent' },
            { id: 3, festivalId: 2, name: 'Clearing' },
        ],
    });

    await db.artist.createMany({
        data: [
            { id: 1, name: 'The Low Tides', genre: 'Indie rock' },
            { id: 2, name: 'Neon Fjord', genre: 'Synth pop' },
            { id: 3, name: 'Kasper Moss', genre: 'Techno' },
            { id: 4, name: 'Birch & Ash', genre: 'Folk' },
        ],
    });

    // Performances 1 and 2 overlap (20:00-21:30 and 21:00-22:30 on two stages),
    // which the Postman tests use to trigger SCHEDULE_CONFLICT.
    await db.performance.createMany({
        data: [
            { id: 1, stageId: 1, artistId: 1, startsAt: at('2027-06-24T20:00'), endsAt: at('2027-06-24T21:30') },
            { id: 2, stageId: 2, artistId: 2, startsAt: at('2027-06-24T21:00'), endsAt: at('2027-06-24T22:30') },
            { id: 3, stageId: 2, artistId: 3, startsAt: at('2027-06-25T23:00'), endsAt: at('2027-06-26T01:00') },
            { id: 4, stageId: 1, artistId: 4, startsAt: at('2027-06-26T18:00'), endsAt: at('2027-06-26T19:00') },
            { id: 5, stageId: 3, artistId: 1, startsAt: at('2027-08-12T19:00'), endsAt: at('2027-08-12T20:30') },
            { id: 6, stageId: 3, artistId: 4, startsAt: at('2027-08-13T17:00'), endsAt: at('2027-08-13T18:00') },
        ],
    });

    // Test users for local development and the Postman collection.
    await db.user.createMany({
        data: [
            { id: 1, username: 'sofie.berg', passwordHash: await hashPassword('Festival-Sofie-2027') },
            { id: 2, username: 'lars.holm', passwordHash: await hashPassword('Festival-Lars-2027') },
        ],
    });

    await db.scheduleEntry.create({ data: { userId: 1, performanceId: 1, note: 'Front row, meet by the bar' } });

    // Move each id sequence past the seeded rows. Tagged templates keep these
    // queries parameterised; the table names are fixed, not input.
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('festival', 'id'), (SELECT MAX(id) FROM festival))`;
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('stage', 'id'), (SELECT MAX(id) FROM stage))`;
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('artist', 'id'), (SELECT MAX(id) FROM artist))`;
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('performance', 'id'), (SELECT MAX(id) FROM performance))`;
    await db.$executeRaw`SELECT setval(pg_get_serial_sequence('"user"', 'id'), (SELECT MAX(id) FROM "user"))`;

    console.log('Seeded 2 festivals, 3 stages, 4 artists, 6 performances, users sofie.berg and lars.holm; performance 1 is in the schedule of sofie.berg');
}

main()
    .catch((error: unknown) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
