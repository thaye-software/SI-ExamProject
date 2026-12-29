import { PrismaPg } from '@prisma/adapter-pg';

import { databaseUrl } from './databaseUrl.js';
import { PrismaClient } from './generated/prisma/client.js';

export const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl() }) });
