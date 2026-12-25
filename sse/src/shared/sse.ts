import type { ServerResponse } from 'node:http';

export const SSE_RETRY_MS = 3000;

export function writeStreamHeaders(response: ServerResponse): void {
    response.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
    });
    response.flushHeaders();
}

export function writeRetry(response: ServerResponse, retryMs = SSE_RETRY_MS): void {
    response.write(`retry: ${retryMs}\n\n`);
}

export function writeEvent(
    response: ServerResponse,
    event: { id: number; event: string; data: unknown },
): void {
    const data = JSON.stringify(event.data);
    response.write(`id: ${event.id}\nevent: ${event.event}\ndata: ${data}\n\n`);
}

export function writeKeepalive(response: ServerResponse): void {
    response.write(': keepalive\n\n');
}
