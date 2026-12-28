import 'dotenv/config';

import { connectDatabase } from '../database/connection.js';
import { buildApp } from './app.js';
import { AuthService } from './auth/authService.js';
import { RedisRevocationStore } from './auth/revocationStore.js';
import { TokenVerifier } from './auth/tokenVerifier.js';
import { appConfig } from './config.js';

const config = appConfig();
const db = connectDatabase();
const revocations = await RedisRevocationStore.connect(config.redisUrl);
const tokenVerifier = new TokenVerifier(config, revocations);
const authService = new AuthService(config, tokenVerifier);
const app = await buildApp({ db, authService, tokenVerifier, allowedOrigins: config.allowedOrigins });

async function shutdown(signal: string): Promise<void> {
    app.log.info({ signal }, 'Shutting down');
    await app.close();
    await Promise.all([db.$disconnect(), revocations.close()]);
    process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ port: config.port, host: '0.0.0.0' });
app.log.info(`Community Football League REST API on http://localhost:${config.port}/api/v1`);
