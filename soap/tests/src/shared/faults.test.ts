import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fault, type FaultName } from '../../../src/shared/faults.js';

const FAULT_NAMES: FaultName[] = ['NotFoundFault', 'ValidationFault', 'ConflictFault'];
const REQUEST_XML = '<soap:Envelope><soap:Body><tns:GetPurchaseOrderByIdRequest><tns:id>abc</tns:id></tns:GetPurchaseOrderByIdRequest></soap:Body></soap:Envelope>';

for (const name of FAULT_NAMES) {
    test(`${name} is a Sender fault with status 400 and its own detail element`, () => {
        const message = `${name} happened`;
        const thrown = fault(name, message);

        assert.equal(thrown.Fault.Code.Value, 'soap:Sender');
        assert.equal(thrown.Fault.statusCode, 400);
        assert.deepEqual(thrown.Fault.Detail, { [`tns:${name}`]: { 'tns:message': message } });
        assert.equal(thrown.Fault.Reason.Text, thrown.Fault.Detail[`tns:${name}`]['tns:message']);
        assert.equal('stack' in thrown, false);
        assert.equal('stack' in thrown.Fault, false);
        assert.equal(JSON.stringify(thrown).includes(REQUEST_XML), false);
        assert.equal(thrown.Fault.Reason.Text.includes('<'), false);
    });
}
