import type { FastifyReply, FastifyRequest } from 'fastify';

export class ApiError extends Error {
    constructor(
        readonly status: number,
        readonly code: string,
        readonly title: string,
        message: string,
        readonly field?: string,
    ) {
        super(message);
    }
}

export const badRequest = (message: string, field?: string): ApiError =>
    new ApiError(400, 'BAD_REQUEST', 'Invalid request', message, field);

export const unauthorized = (message = 'A valid OAuth2 bearer token is required'): ApiError =>
    new ApiError(401, 'UNAUTHORIZED', 'Authentication required', message);

export const forbidden = (message: string): ApiError =>
    new ApiError(403, 'FORBIDDEN', 'Access denied', message);

export const notFound = (resource: string, id?: number): ApiError =>
    new ApiError(404, 'NOT_FOUND', 'Resource not found', id == null ? `${resource} does not exist` : `${resource} ${id} does not exist`);

export const conflict = (message: string): ApiError =>
    new ApiError(409, 'CONFLICT', 'Resource conflict', message);

export function sendProblem(error: ApiError, request: FastifyRequest, reply: FastifyReply): FastifyReply {
    if (error.status === 401) reply.header('WWW-Authenticate', 'Bearer realm="football-league"');
    return reply
        .code(error.status)
        .type('application/problem+json')
        .send({
            type: `/problems/${error.code.toLowerCase().replaceAll('_', '-')}`,
            title: error.title,
            status: error.status,
            detail: error.message,
            instance: request.url,
            code: error.code,
            ...(error.field ? { field: error.field } : {}),
        });
}

