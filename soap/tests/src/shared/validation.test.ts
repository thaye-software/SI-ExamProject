import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { SoapFault } from '../../../src/shared/faults.js';
import { requireId, text } from '../../../src/shared/validation.js';

test('The number 1 is returned', () => {
    assert.equal(requireId(1), 1);
});

test('null, a missing value, 1.5, and the string abc throw ValidationFault', () => {
    for (const value of [null, undefined, 1.5, 'abc']) {
        assert.throws(() => requireId(value), isValidationFault);
    }
});

test('The thrown message names the field passed in, so purchaseOrderId and id can be told apart', () => {
    assert.throws(
        () => requireId(null, 'purchaseOrderId'),
        (error: unknown) => isValidationFault(error) && faultMessage(error).includes('purchaseOrderId'),
    );
    assert.throws(
        () => requireId(null, 'id'),
        (error: unknown) => isValidationFault(error) && faultMessage(error).includes('id') && !faultMessage(error).includes('purchaseOrderId'),
    );
});

test('text() keeps "<3" and "a < b"', () => {
    assert.equal(text('<3', 'deliveryNote', 200), '<3');
    assert.equal(text('a < b', 'deliveryNote', 200), 'a < b');
});

test('text() rejects a disallowed control character', () => {
    assert.throws(() => text('Dock\u0001 3', 'deliveryNote', 200), isValidationFault);
    assert.throws(() => text('Dock\u007f 3', 'deliveryNote', 200), isValidationFault);
});

test('text() rejects a missing value', () => {
    assert.throws(() => text(undefined, 'buyerOrderNumber', 30), isValidationFault);
});

test('text() returns the trimmed value', () => {
    assert.equal(text('  PO-2026-1044  ', 'buyerOrderNumber', 30), 'PO-2026-1044');
});

test('text() allows tab, line feed, and carriage return', () => {
    assert.equal(text('Dock\t3\nask\rfor', 'deliveryNote', 200), 'Dock\t3\nask\rfor');
});

function isValidationFault(error: unknown): error is SoapFault {
    return (
        typeof error === 'object' &&
        error !== null &&
        'Fault' in error &&
        typeof error.Fault === 'object' &&
        error.Fault !== null &&
        'Detail' in error.Fault &&
        typeof error.Fault.Detail === 'object' &&
        error.Fault.Detail !== null &&
        'tns:ValidationFault' in error.Fault.Detail
    );
}

function faultMessage(error: SoapFault): string {
    return error.Fault.Reason.Text;
}
