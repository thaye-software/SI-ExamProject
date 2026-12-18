import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const migrationsDir = path.join(import.meta.dirname, '..', '..', 'database', 'migrations');

test('The committed migration creates both tables, the unique buyer order number, the varchar limits, the foreign key, and ON DELETE RESTRICT', () => {
    const sql = readMigrationSql();

    assert.match(sql, /CREATE TABLE "purchase_order"/);
    assert.match(sql, /CREATE TABLE "purchase_order_line"/);
    assert.match(sql, /CREATE UNIQUE INDEX "purchase_order_buyer_order_number_key"/);
    assert.match(sql, /"buyer_order_number" VARCHAR\(30\)/);
    assert.match(sql, /"ship_to_site" VARCHAR\(20\)/);
    assert.match(sql, /"delivery_note" VARCHAR\(200\)/);
    assert.match(sql, /"article_number" VARCHAR\(32\)/);
    assert.match(sql, /FOREIGN KEY \("purchase_order_id"\) REFERENCES "purchase_order"\("id"\)/);
    assert.match(sql, /ON DELETE RESTRICT/);
});

function readMigrationSql(): string {
    const migrationFolders = readdirSync(migrationsDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name);

    assert.equal(migrationFolders.length, 1, 'expected exactly one committed migration');

    return readFileSync(path.join(migrationsDir, migrationFolders[0], 'migration.sql'), 'utf8');
}
