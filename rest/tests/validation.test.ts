import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ApiError } from '../src/shared/errors.js';
import { pagination, parseId, text } from '../src/shared/validation.js';

describe('request validation', () => {
    it('accepts positive 32-bit ids', () => {
        assert.equal(parseId('id', '2147483647'), 2_147_483_647);
    });

    it('rejects SQL-shaped ids before they reach Prisma', () => {
        assert.throws(() => parseId('id', '1 OR 1=1'), ApiError);
    });

    it('rejects HTML markup in stored free text', () => {
        assert.throws(() => text('summary', '<img src=x onerror=alert(1)>', 1_000), ApiError);
    });

    it('keeps harmless less-than text', () => {
        assert.equal(text('summary', 'Possession was <3 minutes', 1_000), 'Possession was <3 minutes');
    });

    it('applies pagination defaults and trims search text', () => {
        assert.deepEqual(pagination({ q: '  United  ' }), { page: 1, size: 10, q: 'United' });
    });

    it('caps page size at 50', () => {
        assert.throws(() => pagination({ page: '1', size: '51' }), ApiError);
    });
});

