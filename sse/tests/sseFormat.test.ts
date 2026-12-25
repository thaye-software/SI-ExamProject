import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ServerResponse } from 'node:http';

import { writeEvent, writeKeepalive, writeRetry, writeStreamHeaders } from '../src/shared/sse.js';

class FakeResponse {
    status = 0;
    headers: Record<string, string> = {};
    chunks: string[] = [];

    writeHead(status: number, headers: Record<string, string>): this {
        this.status = status;
        this.headers = headers;
        return this;
    }

    flushHeaders(): void {}

    write(chunk: string): boolean {
        this.chunks.push(chunk);
        return true;
    }

    text(): string {
        return this.chunks.join('');
    }
}

test('stream headers are text/event-stream, no-cache and keep-alive', () => {
    const response = new FakeResponse();
    writeStreamHeaders(response as unknown as ServerResponse);
    assert.equal(response.status, 200);
    assert.equal(response.headers['Content-Type'], 'text/event-stream');
    assert.equal(response.headers['Cache-Control'], 'no-cache');
    assert.equal(response.headers.Connection, 'keep-alive');
});

test('retry is written once at the start of the stream', () => {
    const response = new FakeResponse();
    writeRetry(response as unknown as ServerResponse);
    assert.equal(response.text(), 'retry: 3000\n\n');
});

test('an event writes id, event, data and a blank line, with JSON on one line', () => {
    const response = new FakeResponse();
    writeEvent(response as unknown as ServerResponse, {
        id: 14,
        event: 'chat',
        data: { text: 'Hi!\nthere' },
    });
    const body = response.text();
    assert.match(body, /^id: 14\nevent: chat\ndata: /);
    assert.equal(body.endsWith('\n\n'), true);
    const dataLine = body.split('\n').find((line) => line.startsWith('data: '));
    assert.equal(dataLine?.includes('\n'), false);
    assert.equal(JSON.parse(dataLine!.slice(6)).text, 'Hi!\nthere');
});

test('keepalive is a comment frame', () => {
    const response = new FakeResponse();
    writeKeepalive(response as unknown as ServerResponse);
    assert.equal(response.text(), ': keepalive\n\n');
});
