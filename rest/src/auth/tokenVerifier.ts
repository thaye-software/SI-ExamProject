import { createRemoteJWKSet, errors as joseErrors, jwtVerify } from 'jose';

import type { AppConfig } from '../config.js';
import { unauthorized } from '../shared/errors.js';
import type { RevocationStore } from './revocationStore.js';

export type AuthContext = {
    subject: string;
    jwtId: string;
    expiresAt: number;
    roles: string[];
    rawToken: string;
};

export class TokenVerifier {
    private readonly jwks;

    constructor(
        private readonly config: AppConfig,
        private readonly revocations: RevocationStore,
    ) {
        // JOSE downloads and caches Keycloak's public signing keys. The API
        // therefore verifies JWTs locally without sharing Keycloak's secrets.
        this.jwks = createRemoteJWKSet(new URL(config.keycloakJwksUrl));
    }

    async verifyAuthorizationHeader(header: string | undefined): Promise<AuthContext> {
        const match = header?.match(/^Bearer ([A-Za-z0-9._~-]+)$/);
        if (!match) throw unauthorized();

        try {
            const { payload } = await jwtVerify(match[1], this.jwks, {
                // Checking issuer, audience and algorithm prevents a valid JWT
                // created for another service from being accepted here.
                issuer: this.config.keycloakIssuer,
                audience: this.config.oauthAudience,
                algorithms: ['RS256'],
            });
            if (!payload.sub || !payload.jti || !payload.exp) throw unauthorized('The bearer token is missing required claims');
            if (await this.revocations.isRevoked(payload.jti)) throw unauthorized('The bearer token has been revoked');
            const realmAccess = payload.realm_access as { roles?: unknown } | undefined;
            const roles = Array.isArray(realmAccess?.roles)
                ? realmAccess.roles.filter((role): role is string => typeof role === 'string')
                : [];
            return {
                subject: payload.sub,
                jwtId: payload.jti,
                expiresAt: payload.exp,
                roles,
                rawToken: match[1],
            };
        } catch (error: unknown) {
            if (error instanceof joseErrors.JOSEError) throw unauthorized('The bearer token is invalid or expired');
            throw error;
        }
    }

    async revoke(auth: AuthContext): Promise<void> {
        // A blacklist entry only needs to live until the signed JWT expires.
        const seconds = auth.expiresAt - Math.floor(Date.now() / 1000);
        await this.revocations.revoke(auth.jwtId, seconds);
    }
}

