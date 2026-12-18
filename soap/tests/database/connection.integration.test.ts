import assert from 'node:assert/strict';
import { test } from 'node:test';

import { connectDatabase } from '../../database/connection.js';

test('connects and runs SELECT 1', async () => {
    const db = connectDatabase();

    try {
        const rows = await db.$queryRaw<Array<{ value: number }>>`SELECT 1 AS value`;
        assert.equal(rows[0]?.value, 1);
    } finally {
        await db.$disconnect();
    }
});
