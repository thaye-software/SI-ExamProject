import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from './generated/prisma/client.js';

export type Database = PrismaClient;

export function connectDatabase(connectionString: string): Database {
    return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}
