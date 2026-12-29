import type { WebSocket } from 'ws';

type Violation = { field: string; description: string };

// An error the client is told about. Anything else that is thrown is reported as INTERNAL.
export class ApiError extends Error {
    constructor(
        readonly code: string,
        message: string,
        readonly violations?: Violation[],
    ) {
        super(message);
    }
}

export function invalidRequest(violations: Violation[]): ApiError {
    const message = violations.map(({ field, description }) => `${field} ${description}`).join('; ');
    return new ApiError('INVALID_REQUEST', message, violations);
}

// ws ignores a send to a client that has already disconnected.
export function send(socket: WebSocket, reply: object): void {
    socket.send(JSON.stringify(reply));
}

// JSON leaves out the fields that are undefined, so requestId and violations are only sent when there are any.
export function sendError(socket: WebSocket, error: unknown, requestId?: string): void {
    if (error instanceof ApiError) {
        send(socket, { type: 'error', requestId, code: error.code, message: error.message, violations: error.violations });
        return;
    }

    // Logged here, but not described to the client.
    console.error(error);
    send(socket, { type: 'error', requestId, code: 'INTERNAL', message: 'Unexpected error.' });
}
