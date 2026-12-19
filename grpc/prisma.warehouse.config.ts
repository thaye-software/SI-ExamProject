import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// The ETL destination. Use it with --config, e.g.
// npx prisma migrate deploy --config prisma.warehouse.config.ts
export default defineConfig({
    schema: 'etl/schema.prisma',
    migrations: {
        path: 'etl/migrations',
    },
    datasource: {
        url: process.env.WAREHOUSE_URL,
    },
});
