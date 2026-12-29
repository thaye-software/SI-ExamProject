import type { ServerResponse } from 'node:http';

// An error the client is told about. Anything else that is thrown becomes a 500.
export class ApiError extends Error {
    constructor(
        readonly status: number,
        readonly code: string,
        message: string,
        readonly details: Record<string, unknown> = {},
    ) {
        super(message);
    }
}

export function sendJson(response: ServerResponse, status: number, body: unknown): void {
    const json = JSON.stringify(body);
    response.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(json) });
    response.end(json);
}

export function sendError(response: ServerResponse, error: unknown): void {
    if (error instanceof ApiError) {
        sendJson(response, error.status, { code: error.code, message: error.message, ...error.details });
        return;
    }

    // Logged here, but not described to the client.
    console.error(error);
    if (response.headersSent) {
        response.end(); // An event stream was already open, so it is too late for a status code.
        return;
    }
    sendJson(response, 500, { code: 'INTERNAL', message: 'Unexpected error.' });
}
