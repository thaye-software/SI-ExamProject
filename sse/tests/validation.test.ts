import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ValidationError } from '../src/shared/errors.js';
import { parseLastEventId, parsePositiveId, RequestValidator } from '../src/shared/validation.js';
import { parseOrderStatus } from '../src/order/orderTypes.js';

test('positive ids accept 1 and 2147483647', () => {
    new RequestValidator().positiveId('customerId', 1).positiveId('orderId', 2_147_483_647).throwIfInvalid();
});

test('1 OR 1=1, abc, 0, negatives and values above int32 are rejected', () => {
    for (const value of ['1 OR 1=1', 'abc', 0, -1, 2_147_483_648, 1.5, undefined]) {
        assert.throws(() => new RequestValidator().positiveId('customerId', value).throwIfInvalid(), ValidationError);
    }
    assert.throws(() => parsePositiveId('orderId', '1 OR 1=1'), ValidationError);
    assert.throws(() => parsePositiveId('orderId', 'abc'), ValidationError);
});

test('HTML markup is rejected and the message names the field', () => {
    assert.throws(
        () => new RequestValidator().text('text', '<script>alert(1)</script>', 500).throwIfInvalid(),
        (error: unknown) => error instanceof ValidationError && error.message.includes('text') && !error.message.includes('<script>'),
    );
});

test('<3 is stored', () => {
    new RequestValidator().text('text', '<3', 500).text('deliveryAddress', 'Sushi <3', 255).throwIfInvalid();
});

test('control characters other than tab, line feed and carriage return are rejected', () => {
    assert.throws(() => new RequestValidator().text('text', 'Dock\u0001 3', 500).throwIfInvalid(), ValidationError);
    new RequestValidator().text('text', 'Dock\t3\nask\rfor', 500).throwIfInvalid();
});

test('item text is required and at most 100 characters', () => {
    assert.throws(() => new RequestValidator().text('items[0]', ' ', 100).throwIfInvalid(), ValidationError);
    assert.throws(() => new RequestValidator().text('items[0]', 'x'.repeat(101), 100).throwIfInvalid(), ValidationError);
});

test('status names are accepted case-insensitively', () => {
    assert.equal(parseOrderStatus('picked_up'), 'PICKED_UP');
    assert.equal(parseOrderStatus('DELIVERED'), 'DELIVERED');
    assert.equal(parseOrderStatus('driver'), undefined);
});

test('Last-Event-ID 0 and a positive integer are accepted', () => {
    assert.equal(parseLastEventId(undefined), undefined);
    assert.equal(parseLastEventId(''), undefined);
    assert.equal(parseLastEventId('0'), 0);
    assert.equal(parseLastEventId('14'), 14);
});

test('a bad Last-Event-ID is INVALID_REQUEST', () => {
    assert.throws(() => parseLastEventId('abc'), ValidationError);
    assert.throws(() => parseLastEventId('-1'), ValidationError);
    assert.throws(() => parseLastEventId('1.5'), ValidationError);
});
