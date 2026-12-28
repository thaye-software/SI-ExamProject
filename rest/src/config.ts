import { allowedOrigins } from './shared/browserCallGuard.js';

export type AppConfig = {
    port: number;
    allowedOrigins: ReadonlySet<string>;
    redisUrl: string;
    keycloakInternalUrl: string;
    keycloakIssuer: string;
    keycloakJwksUrl: string;
    oauthClientId: string;
    oauthAudience: string;
};

export function appConfig(): AppConfig {
    const port = Number(process.env.REST_PORT ?? 3000);
    return {
        port,
        allowedOrigins: allowedOrigins(port),
        redisUrl: process.env.REDIS_URL ?? `redis://127.0.0.1:${process.env.REDIS_PORT ?? 6380}`,
        keycloakInternalUrl: process.env.KEYCLOAK_INTERNAL_URL ?? 'http://127.0.0.1:8080',
        keycloakIssuer: process.env.KEYCLOAK_ISSUER ?? 'http://localhost:8080/realms/football-league',
        keycloakJwksUrl:
            process.env.KEYCLOAK_JWKS_URL ??
            'http://127.0.0.1:8080/realms/football-league/protocol/openid-connect/certs',
        oauthClientId: process.env.OAUTH_CLIENT_ID ?? 'football-league-postman',
        oauthAudience: process.env.OAUTH_AUDIENCE ?? 'football-league-api',
    };
}

