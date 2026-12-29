import type { FastifyReply, FastifyRequest } from 'fastify';
import { createRemoteJWKSet, errors, jwtVerify } from 'jose';
import { createClient } from 'redis';

import { readBody, readOptionalText, readText } from './input.js';
import { ApiError, badRequest, notFound, unauthorized } from './replies.js';

const keycloakUrl = process.env.KEYCLOAK_INTERNAL_URL ?? 'http://127.0.0.1:8080';
const issuer = process.env.KEYCLOAK_ISSUER ?? 'http://localhost:8080/realms/football-league';
const jwksUrl =
    process.env.KEYCLOAK_JWKS_URL ?? 'http://127.0.0.1:8080/realms/football-league/protocol/openid-connect/certs';
const clientId = process.env.OAUTH_CLIENT_ID ?? 'football-league-postman';
const audience = process.env.OAUTH_AUDIENCE ?? 'football-league-api';

// Keycloak's public keys, downloaded when first needed and then cached. With them this API can check a
// token by itself, without asking Keycloak and without knowing its secrets.
const keycloakKeys = createRemoteJWKSet(new URL(jwksUrl));

// The ids of tokens that were logged out before they expired.
export const revokedTokens = createClient({
    url: process.env.REDIS_URL ?? `redis://127.0.0.1:${process.env.REDIS_PORT ?? 6380}`,
});
revokedTokens.on('error', (error) => console.error('Redis error', error));

export type User = { id: string; isAdmin: boolean; tokenId: string; tokenExpiresAt: number };

// POST /auth/tokens logs in
export async function createToken(request: FastifyRequest, reply: FastifyReply) {
    const body = readBody(request);
    const username = readText('username', body.username, 50);
    const password = body.password;
    if (typeof password !== 'string' || password.length === 0 || password.length > 200) {
        throw badRequest('password must be 1 to 200 characters', 'password');
    }

    // The first login after Keycloak starts can take several seconds.
    const form = { grant_type: 'password', client_id: clientId, username, password, scope: 'openid profile' };
    const response = await callKeycloak('token', form, 15_000);
    if (!response.ok) throw unauthorized('Wrong username or password');
    const tokens = (await response.json()) as { access_token: string };
    const { tokenId } = await verifyToken(tokens.access_token);

    const self = `/api/v1/auth/tokens/${tokenId}`;
    reply.header('Cache-Control', 'no-store');
    reply.header('Pragma', 'no-cache');
    reply.header('Location', self);
    return {
        ...tokens,
        tokenId,
        _links: {
            self: { href: self },
            delete: { href: self, method: 'DELETE' },
            matchReports: { href: '/api/v1/match-reports?page=1&size=10' },
        },
    };
}

// DELETE /auth/tokens/{tokenId} logs out
export async function deleteToken(request: FastifyRequest, reply: FastifyReply) {
    const user = await authenticate(request);
    const tokenId = readText('tokenId', (request.params as { tokenId: string }).tokenId, 200);
    // A user can only delete the token they sent. Any other id gives 404, whether it exists or not.
    if (tokenId !== user.tokenId) throw notFound('Token');
    const body = request.body == null ? {} : readBody(request);
    const refreshToken = readOptionalText('refreshToken', body.refreshToken, 5_000);

    // The access token stops working right away, even if Keycloak is down. Redis can forget it when it expires.
    const secondsLeft = user.tokenExpiresAt - Math.floor(Date.now() / 1000);
    await revokedTokens.set(`revoked:${tokenId}`, '1', { EX: Math.max(1, secondsLeft) });

    // Keycloak answers 400 for a refresh token that is already invalid. That is fine, the user is logged out.
    if (refreshToken) {
        const response = await callKeycloak('logout', { client_id: clientId, refresh_token: refreshToken }, 5_000);
        if (response.status >= 500) throw keycloakUnavailable();
    }

    reply.header('Cache-Control', 'no-store');
    return {
        _links: {
            tokens: { href: '/api/v1/auth/tokens', method: 'POST' },
            clubs: { href: '/api/v1/clubs?page=1&size=10' },
            fixtures: { href: '/api/v1/fixtures?page=1&size=10' },
        },
    };
}

// Every endpoint that needs a login calls this first.
export async function authenticate(request: FastifyRequest): Promise<User> {
    const token = request.headers.authorization?.match(/^Bearer ([A-Za-z0-9._~-]+)$/)?.[1];
    if (!token) throw unauthorized('A valid OAuth2 bearer token is required');
    return verifyToken(token);
}

async function verifyToken(token: string): Promise<User> {
    // Checks the signature and expiry. The issuer and audience make sure the token was made for this API,
    // and fixing the algorithm stops an attacker from choosing a weaker one.
    const rules = { issuer, audience, algorithms: ['RS256'] };
    const { payload } = await jwtVerify(token, keycloakKeys, rules).catch((error) => {
        throw error instanceof errors.JOSEError ? unauthorized('The bearer token is invalid or expired') : error;
    });
    if (!payload.sub || !payload.jti || !payload.exp) throw unauthorized('The bearer token is missing required claims');
    if (await revokedTokens.exists(`revoked:${payload.jti}`)) throw unauthorized('The bearer token has been revoked');

    const realmAccess = payload.realm_access as { roles?: string[] } | undefined;
    return {
        id: payload.sub,
        isAdmin: realmAccess?.roles?.includes('league-admin') ?? false,
        tokenId: payload.jti,
        tokenExpiresAt: payload.exp,
    };
}

async function callKeycloak(endpoint: string, form: Record<string, string>, timeoutMs: number): Promise<Response> {
    try {
        return await fetch(`${keycloakUrl}/realms/football-league/protocol/openid-connect/${endpoint}`, {
            method: 'POST',
            body: new URLSearchParams(form),
            signal: AbortSignal.timeout(timeoutMs),
        });
    } catch {
        throw keycloakUnavailable();
    }
}

function keycloakUnavailable(): ApiError {
    const message = 'The authorization server is unavailable';
    return new ApiError(503, 'AUTHORIZATION_SERVER_UNAVAILABLE', 'Service unavailable', message);
}
