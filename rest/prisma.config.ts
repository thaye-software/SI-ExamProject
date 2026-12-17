import 'dotenv/config';
import { defineConfig } from 'prisma/config';

import { databaseUrl } from './database/databaseUrl.js';

export default defineConfig({
    schema: 'database/schema.prisma',
    migrations: {
        path: 'database/migrations',
        seed: 'tsx database/seed.ts',
    },
    datasource: {
        url: databaseUrl(),
    },
});

