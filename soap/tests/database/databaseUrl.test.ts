import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { databaseUrl } from '../../database/databaseUrl.js';

const originalDatabaseUrl = process.env.DATABASE_URL;
const originalPostgresPort = process.env.POSTGRES_PORT;

afterEach(() => {
    restoreEnv('DATABASE_URL', originalDatabaseUrl);
    restoreEnv('POSTGRES_PORT', originalPostgresPort);
});

test('With DATABASE_URL unset, the url is the local Guldberg Teknik database', () => {
    delete process.env.DATABASE_URL;
    delete process.env.POSTGRES_PORT;

    assert.equal(
        databaseUrl(),
        'postgresql://guldbergteknik:guldbergteknik@127.0.0.1:5434/guldbergteknik?schema=public',
    );
});

test('POSTGRES_PORT overrides the port', () => {
    delete process.env.DATABASE_URL;
    process.env.POSTGRES_PORT = '5544';

    assert.equal(
        databaseUrl(),
        'postgresql://guldbergteknik:guldbergteknik@127.0.0.1:5544/guldbergteknik?schema=public',
    );
});

test('DATABASE_URL, when set, is returned unchanged', () => {
    process.env.DATABASE_URL = 'postgresql://exam:exam@db.example:5432/other?schema=public';
    process.env.POSTGRES_PORT = '5544';

    assert.equal(databaseUrl(), 'postgresql://exam:exam@db.example:5432/other?schema=public');
});

function restoreEnv(name: 'DATABASE_URL' | 'POSTGRES_PORT', value: string | undefined): void {
    if (value === undefined) {
        delete process.env[name];
        return;
    }

    process.env[name] = value;
}
