import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

// Independent expectation for new Windows installations. Historical fixtures keep their own versions.
const currentSchema = 11;

export function checkCurrentDatabase(path, checkContents) {
  const database = new DatabaseSync(path, { readOnly: true });
  try {
    assert.equal(
      database.prepare('PRAGMA user_version').get().user_version,
      currentSchema,
      'Unexpected Vault schema',
    );
    assert.equal(database.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.deepEqual(database.prepare('PRAGMA foreign_key_check').all(), []);
    checkContents(database);
  } finally {
    database.close();
  }
  console.log(
    `SQLite schema v${currentSchema}, integrity, foreign keys and persisted contents verified`,
  );
}
