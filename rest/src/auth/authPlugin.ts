import type { FastifyReply, FastifyRequest } from 'fastify';

import { forbidden } from '../shared/errors.js';
import type { AuthContext, TokenVerifier } from './tokenVerifier.js';

declare module 'fastify' {
    interface FastifyRequest {
        auth: AuthContext | null;
    }
}

export function authenticationHook(verifier: TokenVerifier) {
    return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
        request.auth = await verifier.verifyAuthorizationHeader(request.headers.authorization);
    };
}

export function requireAuth(request: FastifyRequest): AuthContext {
    if (!request.auth) throw forbidden('This operation requires an authenticated member');
    return request.auth;
}

