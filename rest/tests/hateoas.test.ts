import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { InMemoryRevocationStore } from '../src/auth/revocationStore.js';
import { pagedCollection } from '../src/shared/hateoas.js';

describe('HATEOAS pagination', () => {
    it('keeps search and filters in navigation links', () => {
        const result = pagedCollection(
            'matchReports',
            '/api/v1/match-reports',
            { page: 2, size: 2, q: 'United' },
            7,
            [{ id: 3 }],
            { status: 'draft' },
        ) as {
            _links: Record<string, { href: string }>;
            page: Record<string, number>;
        };

        assert.equal(
            result._links.next.href,
            '/api/v1/match-reports?page=3&size=2&q=United&status=draft',
        );
        assert.equal(
            result._links.prev.href,
            '/api/v1/match-reports?page=1&size=2&q=United&status=draft',
        );
        assert.deepEqual(result.page, { number: 2, size: 2, totalItems: 7, totalPages: 4 });
    });
});

describe('JWT blacklist', () => {
    it('revokes a JWT ID immediately', async () => {
        const store = new InMemoryRevocationStore();
        assert.equal(await store.isRevoked('jwt-1'), false);
        await store.revoke('jwt-1', 60);
        assert.equal(await store.isRevoked('jwt-1'), true);
    });
});
