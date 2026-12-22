import { PrismaPg } from '@prisma/adapter-pg';

import { databaseUrl } from './databaseUrl.js';
import { PrismaClient } from './generated/prisma/client.js';

export type Database = PrismaClient;

export function connectDatabase(connectionString = databaseUrl()): Database {
    return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

