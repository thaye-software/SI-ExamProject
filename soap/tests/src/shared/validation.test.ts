import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { SoapFault } from '../../../src/shared/faults.js';
import { requireId } from '../../../src/shared/validation.js';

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
