import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { InMemoryRevocationStore } from '../src/auth/revocationStore.js';
import { deletedMatchReportRepresentation, logoutRepresentation, tokenRepresentation } from '../src/representations.js';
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

    it('links a created token to logout and the match-report collection', () => {
        const result = tokenRepresentation(
            {
                access_token: 'access',
                expires_in: 300,
                refresh_expires_in: 1800,
                refresh_token: 'refresh',
                token_type: 'Bearer',
                'not-before-policy': 0,
                session_state: 'session',
                scope: 'openid profile',
            },
            'onrtro:jwt-1',
        ) as { tokenId: string; _links: Record<string, { href: string; method?: string }> };

        assert.equal(result.tokenId, 'onrtro:jwt-1');
        assert.equal(result._links.self.href, '/api/v1/auth/tokens/onrtro:jwt-1');
        assert.equal(result._links.delete.method, 'DELETE');
        assert.equal(result._links.matchReports.href, '/api/v1/match-reports?page=1&size=10');
    });

    it('links logout to token creation and the public collections', () => {
        const result = logoutRepresentation() as { _links: Record<string, { href: string; method?: string }> };
        assert.equal(result._links.tokens.href, '/api/v1/auth/tokens');
        assert.equal(result._links.tokens.method, 'POST');
        assert.equal(result._links.clubs.href, '/api/v1/clubs?page=1&size=10');
        assert.equal(result._links.fixtures.href, '/api/v1/fixtures?page=1&size=10');
    });

    it('links a deleted match report to the collection and fixture', () => {
        const result = deletedMatchReportRepresentation(5) as { _links: Record<string, { href: string }> };
        assert.equal(result._links.collection.href, '/api/v1/match-reports?page=1&size=10');
        assert.equal(result._links.fixture.href, '/api/v1/fixtures/5');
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
