import 'dotenv/config';

import { execSync } from 'node:child_process';

import { shardUrls } from './shards.js';

// Every shard has the same tables, so the same migrations run against each.
for (const url of shardUrls()) {
    execSync('npx prisma migrate deploy', { stdio: 'inherit', env: { ...process.env, DATABASE_URL: url } });
}
