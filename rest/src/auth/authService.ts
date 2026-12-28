import type { AppConfig } from '../config.js';
import { ApiError, unauthorized } from '../shared/errors.js';
import type { AuthContext } from './tokenVerifier.js';
import { TokenVerifier } from './tokenVerifier.js';

export type OAuthTokenResponse = {
    access_token: string;
    expires_in: number;
    refresh_expires_in: number;
    refresh_token: string;
    token_type: string;
    'not-before-policy': number;
    session_state: string;
    scope: string;
};

export class AuthService {
    constructor(
        private readonly config: AppConfig,
        private readonly verifier: TokenVerifier,
    ) {}

    async login(username: string, password: string): Promise<OAuthTokenResponse> {
        const body = new URLSearchParams({
            grant_type: 'password',
            client_id: this.config.oauthClientId,
            username,
            password,
            scope: 'openid profile',
        });

        let response: Response;
        try {
            response = await fetch(
                `${this.config.keycloakInternalUrl}/realms/football-league/protocol/openid-connect/token`,
                {
                    method: 'POST',
                    headers: { 'content-type': 'application/x-www-form-urlencoded' },
                    body,
                    // The first login after Keycloak starts can take several seconds.
                    signal: AbortSignal.timeout(15_000),
                },
            );
        } catch {
            throw new ApiError(503, 'AUTHORIZATION_SERVER_UNAVAILABLE', 'Service unavailable', 'The authorization server is unavailable');
        }

        if (!response.ok) throw unauthorized('Wrong username or password');
        return (await response.json()) as OAuthTokenResponse;
    }

    async logout(auth: AuthContext, refreshToken?: string): Promise<void> {
        // The access token is revoked immediately in Redis even if the
        // authorization server is temporarily unreachable.
        await this.verifier.revoke(auth);
        if (!refreshToken) return;

        try {
            const response = await fetch(
                `${this.config.keycloakInternalUrl}/realms/football-league/protocol/openid-connect/logout`,
                {
                    method: 'POST',
                    headers: { 'content-type': 'application/x-www-form-urlencoded' },
                    body: new URLSearchParams({ client_id: this.config.oauthClientId, refresh_token: refreshToken }),
                    signal: AbortSignal.timeout(5_000),
                },
            );
            // Invalid/already-revoked refresh tokens keep logout idempotent.
            if (!response.ok && response.status >= 500) {
                throw new ApiError(503, 'AUTHORIZATION_SERVER_UNAVAILABLE', 'Service unavailable', 'The authorization server is unavailable');
            }
        } catch (error: unknown) {
            if (error instanceof ApiError) throw error;
            throw new ApiError(503, 'AUTHORIZATION_SERVER_UNAVAILABLE', 'Service unavailable', 'The authorization server is unavailable');
        }
    }
}

