import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from './generated/prisma/client.js';

export type Database = PrismaClient;

export function connectDatabase(databaseUrl = process.env.DATABASE_URL): Database {
    if (!databaseUrl) {
        throw new Error('DATABASE_URL is not set. Copy .env.example to .env.');
    }
    return new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
}
