import type { FastifyInstance } from 'fastify';

import type { AuthService } from '../auth/authService.js';
import { authenticationHook, requireAuth } from '../auth/authPlugin.js';
import type { TokenVerifier } from '../auth/tokenVerifier.js';
import { badRequest } from '../shared/errors.js';
import { objectBody, optionalText, text } from '../shared/validation.js';

export function registerAuthRoutes(app: FastifyInstance, authService: AuthService, verifier: TokenVerifier): void {
    app.post(
        '/api/v1/auth/login',
        { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
        async (request, reply) => {
            const body = objectBody(request.body);
            const username = text('username', body.username, 50);
            if (typeof body.password !== 'string' || body.password.length === 0 || body.password.length > 200) {
                throw badRequest('password must be 1 to 200 characters', 'password');
            }
            const tokens = await authService.login(username, body.password);
            return reply.header('Cache-Control', 'no-store').header('Pragma', 'no-cache').send(tokens);
        },
    );

    app.post(
        '/api/v1/auth/logout',
        { preHandler: authenticationHook(verifier) },
        async (request, reply) => {
            const body = objectBody(request.body);
            const refreshToken = optionalText('refreshToken', body.refreshToken, 5_000);
            await authService.logout(requireAuth(request), refreshToken);
            return reply.code(204).send();
        },
    );
}

