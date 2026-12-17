import { PrismaPg } from '@prisma/adapter-pg';

import { requiredEnv } from '../database/env.js';
import { PrismaClient } from './generated/prisma/client.js';

export type Warehouse = PrismaClient;

export function connectWarehouse(): Warehouse {
    return new PrismaClient({ adapter: new PrismaPg({ connectionString: requiredEnv('WAREHOUSE_URL') }) });
}
