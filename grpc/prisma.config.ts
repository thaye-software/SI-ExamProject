import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
    schema: 'database/schema.prisma',
    migrations: {
        path: 'database/migrations',
        seed: 'tsx database/seed.ts',
    },
    datasource: {
        // database/setupShards.ts sets DATABASE_URL to migrate each shard in turn.
        // Otherwise the Prisma CLI works on shard 0. prisma generate needs no database,
        // so building without a .env is fine.
        url: process.env.DATABASE_URL ?? process.env.SHARD_0_URL,
    },
});
