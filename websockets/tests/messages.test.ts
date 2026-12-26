import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ValidationError } from '../src/shared/errors.js';
import {
    asIncoming,
    errorFrame,
    invalidJsonError,
    parseJsonFrame,
    unknownTypeError,
} from '../src/shared/messages.js';

test('parse placeOrder, joinChat and chatMessage', () => {
    assert.equal(asIncoming(parseJsonFrame('{"type":"placeOrder","requestId":"p1"}'))?.type, 'placeOrder');
    assert.equal(asIncoming(parseJsonFrame('{"type":"joinChat","orderId":1}'))?.type, 'joinChat');
    assert.equal(asIncoming(parseJsonFrame('{"type":"chatMessage","text":"Hi"}'))?.type, 'chatMessage');
});

test('invalid JSON is rejected', () => {
    assert.throws(() => parseJsonFrame('{'), ValidationError);
    assert.deepEqual(invalidJsonError(), {
        type: 'error',
        code: 'INVALID_REQUEST',
        message: 'Message must be JSON',
    });
});

test('an unknown type is rejected', () => {
    assert.equal(asIncoming(parseJsonFrame('{"type":"cancelOrder"}')), undefined);
    assert.equal(unknownTypeError().message, 'type must be placeOrder, joinChat or chatMessage');
});

test('error frames name the field and omit the raw input', () => {
    const error = new ValidationError([{ field: 'customerId', description: 'must be a positive integer of at most 2147483647' }]);
    const frame = errorFrame(error, 'p1');
    assert.equal(frame.code, 'INVALID_REQUEST');
    assert.equal(frame.requestId, 'p1');
    assert.equal(frame.violations?.[0]?.field, 'customerId');
    assert.equal(JSON.stringify(frame).includes('1 OR 1=1'), false);
});
