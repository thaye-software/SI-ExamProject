import type { FastifyInstance } from 'fastify';

import type { AuthService } from '../auth/authService.js';
import { authenticationHook, requireAuth } from '../auth/authPlugin.js';
import type { TokenVerifier } from '../auth/tokenVerifier.js';
import { logoutRepresentation, tokenRepresentation } from '../representations.js';
import { badRequest, notFound } from '../shared/errors.js';
import { objectBody, optionalText, text } from '../shared/validation.js';

function optionalRefreshToken(bodyValue: unknown): string | undefined {
    if (bodyValue == null || bodyValue === '') return undefined;
    const body = objectBody(bodyValue);
    return optionalText('refreshToken', body.refreshToken, 5_000);
}

export function registerAuthRoutes(app: FastifyInstance, authService: AuthService, verifier: TokenVerifier): void {
    app.post(
        '/api/v1/auth/tokens',
        { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
        async (request, reply) => {
            const body = objectBody(request.body);
            const username = text('username', body.username, 50);
            if (typeof body.password !== 'string' || body.password.length === 0 || body.password.length > 200) {
                throw badRequest('password must be 1 to 200 characters', 'password');
            }
            const tokens = await authService.login(username, body.password);
            // The JWT ID is the token resource identifier used by DELETE /auth/tokens/{tokenId}.
            const issued = await verifier.verifyAuthorizationHeader(`Bearer ${tokens.access_token}`);
            return reply
                .header('Cache-Control', 'no-store')
                .header('Pragma', 'no-cache')
                .header('Location', `/api/v1/auth/tokens/${issued.jwtId}`)
                .send(tokenRepresentation(tokens, issued.jwtId));
        },
    );

    app.delete<{ Params: { tokenId: string } }>(
        '/api/v1/auth/tokens/:tokenId',
        { preHandler: authenticationHook(verifier) },
        async (request, reply) => {
            const tokenId = text('tokenId', request.params.tokenId, 200);
            const auth = requireAuth(request);
            // Hide other token IDs: a caller may only delete the bearer token they presented.
            if (tokenId !== auth.jwtId) throw notFound('Token');
            await authService.logout(auth, optionalRefreshToken(request.body));
            return reply.header('Cache-Control', 'no-store').send(logoutRepresentation());
        },
    );
}
