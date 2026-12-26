import assert from 'node:assert/strict';
import { test } from 'node:test';

const baseUrl = process.env.BASE_URL ?? 'http://localhost:3000/api/v1';

async function call(path, init = {}) {
    const response = await fetch(`${baseUrl}${path}`, init);
    const text = await response.text();
    const body = text ? JSON.parse(text) : null;
    return { response, body };
}

const json = (body, token, headers = {}) => ({
    headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
    },
    body: JSON.stringify(body),
});

test('live REST API satisfies the positive, negative and security flows', async () => {
    assert.equal((await fetch('http://localhost:3000/documentation/')).status, 200);
    assert.equal((await fetch('http://localhost:3000/openapi.yaml')).status, 200);

    const login = await call('/auth/tokens', {
        method: 'POST',
        ...json({ username: 'alice', password: 'football-alice' }),
    });
    assert.equal(login.response.status, 200);
    assert.equal(login.body.token_type, 'Bearer');
    assert.equal(typeof login.body.tokenId, 'string');
    assert.equal(login.body._links.self.href, `/api/v1/auth/tokens/${login.body.tokenId}`);
    assert.equal(login.body._links.delete.method, 'DELETE');
    const accessToken = login.body.access_token;
    const refreshToken = login.body.refresh_token;
    const tokenId = login.body.tokenId;
    const auth = { authorization: `Bearer ${accessToken}` };

    // Remove a stale fixture-5 draft if a previous interrupted run created one.
    const currentReports = await call('/match-reports?page=1&size=50', { headers: auth });
    assert.equal(currentReports.response.status, 200);
    const stale = currentReports.body._embedded.matchReports.find((report) => report.fixture.id === 5 && report.status === 'draft');
    if (stale) {
        const staleDelete = await call(`/match-reports/${stale.id}`, { method: 'DELETE', headers: auth });
        assert.equal(staleDelete.response.status, 200);
        assert.equal(staleDelete.body._links.fixture.href, '/api/v1/fixtures/5');
    }

    const clubs = await call('/clubs?q=K%C3%B8benhavn&page=1&size=1');
    assert.equal(clubs.response.status, 200);
    assert.equal(clubs.body.page.size, 1);
    assert.ok(clubs.body._links.next);
    assert.equal((await call('/clubs/1')).body.name, 'Nørrebro United');

    const fixtures = await call('/fixtures?q=United&page=1&size=2&status=completed');
    assert.equal(fixtures.response.status, 200);
    assert.ok(Array.isArray(fixtures.body._embedded.fixtures));
    assert.equal((await call('/fixtures/1')).body._links.matchReport.href, '/api/v1/match-reports/1');

    const reports = await call('/match-reports?q=counterattack&page=1&size=1&status=draft', { headers: auth });
    assert.equal(reports.response.status, 200);
    assert.equal(reports.body.page.totalItems, 1);
    const reportOne = await call('/match-reports/1', { headers: auth });
    assert.equal(reportOne.response.status, 200);
    assert.equal(reportOne.body._links.update.method, 'PUT');

    const created = await call('/match-reports', {
        method: 'POST',
        ...json({ fixtureId: 5, homeScore: 3, awayScore: 2, summary: 'Open match decided in added time.' }, accessToken),
    });
    assert.equal(created.response.status, 201);
    assert.equal(created.response.headers.get('location'), `/api/v1/match-reports/${created.body.id}`);

    const replaced = await call(`/match-reports/${created.body.id}`, {
        method: 'PUT',
        ...json({ fixtureId: 5, homeScore: 3, awayScore: 1, summary: 'The home club controlled the second half.', status: 'draft' }, accessToken),
    });
    assert.equal(replaced.response.status, 200);
    assert.equal(replaced.body.awayScore, 1);
    const deleted = await call(`/match-reports/${created.body.id}`, { method: 'DELETE', headers: auth });
    assert.equal(deleted.response.status, 200);
    assert.equal(deleted.body._links.collection.href, '/api/v1/match-reports?page=1&size=10');
    assert.equal(deleted.body._links.fixture.href, '/api/v1/fixtures/5');

    assert.equal((await call('/clubs?page=0&size=51')).response.status, 400);
    assert.equal((await call('/fixtures/99999')).response.status, 404);
    assert.equal((await call('/match-reports?page=1&size=10')).response.status, 401);
    assert.equal((await call('/match-reports/2', { headers: auth })).response.status, 404);
    assert.equal(
        (await call('/match-reports', {
            method: 'POST',
            ...json({ fixtureId: 3, homeScore: 1, awayScore: 0, summary: 'Fixture has not been played.' }, accessToken),
        })).response.status,
        409,
    );

    const injection = new URLSearchParams({ q: "' OR '1'='1' --", page: '1', size: '10' });
    const injectionResult = await call(`/clubs?${injection}`);
    assert.equal(injectionResult.response.status, 200);
    assert.equal(injectionResult.body.page.totalItems, 0);
    assert.equal(
        (await call('/match-reports', {
            method: 'POST',
            ...json({ fixtureId: 5, homeScore: 1, awayScore: 1, summary: '<script>alert(1)</script>' }, accessToken),
        })).response.status,
        400,
    );
    assert.equal((await call('/clubs?page=1&size=10', { headers: { origin: 'https://evil.example' } })).response.status, 403);

    const logout = await call(`/auth/tokens/${encodeURIComponent(tokenId)}`, {
        method: 'DELETE',
        ...json({ refreshToken }, accessToken),
    });
    assert.equal(logout.response.status, 200);
    assert.equal(logout.body._links.tokens.href, '/api/v1/auth/tokens');
    assert.equal(logout.body._links.tokens.method, 'POST');
    const revoked = await call('/match-reports?page=1&size=10', { headers: auth });
    assert.equal(revoked.response.status, 401);
    assert.match(revoked.body.detail, /revoked/i);
});
