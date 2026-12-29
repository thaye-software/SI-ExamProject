import type { FastifyReply, FastifyRequest } from 'fastify';

// An error the client is told about. Anything else that is thrown becomes a 500.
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

export function badRequest(message: string, field?: string): ApiError {
    return new ApiError(400, 'BAD_REQUEST', 'Invalid request', message, field);
}

export function unauthorized(message: string): ApiError {
    return new ApiError(401, 'UNAUTHORIZED', 'Authentication required', message);
}

export function forbidden(message: string): ApiError {
    return new ApiError(403, 'FORBIDDEN', 'Access denied', message);
}

export function notFound(resource: string): ApiError {
    return new ApiError(404, 'NOT_FOUND', 'Resource not found', `${resource} does not exist`);
}

export function conflict(message: string): ApiError {
    return new ApiError(409, 'CONFLICT', 'Resource conflict', message);
}

// Every error ends up here and is sent as application/problem+json (RFC 9457).
export function sendError(error: unknown, request: FastifyRequest, reply: FastifyReply): void {
    const problem = error instanceof ApiError ? error : fromFastify(error, request);
    if (problem.status === 401) {
        reply.header('WWW-Authenticate', 'Bearer realm="football-league"');
    }
    reply.code(problem.status).type('application/problem+json').send({
        type: `/problems/${problem.code.toLowerCase().replaceAll('_', '-')}`,
        title: problem.title,
        status: problem.status,
        detail: problem.message,
        instance: request.url,
        code: problem.code,
        field: problem.field, // JSON leaves this out when it is undefined.
    });
}

// Fastify throws its own errors for requests it refuses, before any of our functions run.
function fromFastify(error: unknown, request: FastifyRequest): ApiError {
    const status = (error as { statusCode?: number } | null)?.statusCode ?? 500;
    if (status === 413) {
        return new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Payload too large', 'The request body must be at most 32 KiB');
    }
    if (status === 415) {
        return new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported media type', 'Content-Type must be application/json');
    }
    if (status === 429) {
        return new ApiError(429, 'TOO_MANY_REQUESTS', 'Too many requests', 'Too many requests; try again later');
    }
    if (status >= 400 && status < 500) {
        return badRequest('The request could not be read; a body must be valid JSON');
    }

    // A bug or a failing database. Logged here, but not described to the client.
    request.log.error(error);
    return new ApiError(500, 'INTERNAL_ERROR', 'Internal server error', 'An unexpected error occurred');
}

// One page of a collection, with links to the other pages. The links repeat the client's filters.
export function pagedCollection(
    path: string,
    filters: { page: number; size: number } & Record<string, string | number | undefined>,
    totalItems: number,
    embedded: Record<string, unknown[]>,
) {
    const { page, size } = filters;
    const totalPages = Math.ceil(totalItems / size);
    const linkTo = (number: number) => {
        const used = Object.entries({ ...filters, page: number }).filter(([, value]) => value);
        return { href: `${path}?${new URLSearchParams(used.map(([name, value]) => [name, String(value)]))}` };
    };

    return {
        _links: {
            self: linkTo(page),
            first: linkTo(1),
            last: linkTo(Math.max(totalPages, 1)),
            prev: page > 1 ? linkTo(page - 1) : undefined,
            next: page < totalPages ? linkTo(page + 1) : undefined,
        },
        page: { number: page, size, totalItems, totalPages },
        _embedded: embedded,
    };
}
