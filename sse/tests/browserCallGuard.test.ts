import assert from 'node:assert/strict';
import { test } from 'node:test';

import { browserCallHeader, browserCallRejectedBody } from '../src/shared/browserCallGuard.js';

test('Origin present is a browser call', () => {
    assert.equal(browserCallHeader({ origin: 'https://evil.example' }), 'origin');
});

test('Sec-Fetch-Site present is a browser call', () => {
    assert.equal(browserCallHeader({ 'sec-fetch-site': 'cross-site' }), 'sec-fetch-site');
});

test('neither header is not a browser call', () => {
    assert.equal(browserCallHeader({}), undefined);
});

test('the rejected body names the header and does not echo the value', () => {
    assert.deepEqual(browserCallRejectedBody('origin'), {
        code: 'BROWSER_CALL_REJECTED',
        message: 'Calls from web pages are not accepted',
        header: 'origin',
    });
});
