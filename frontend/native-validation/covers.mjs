import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { crc32, deflateSync } from 'node:zlib';

const launch = promisify(execFile);
const pickerScript = fileURLToPath(new URL('./cover-picker.ps1', import.meta.url));
const title = 'Native cover specimen';

function png(width, height) {
  function chunk(name, data) {
    const header = Buffer.alloc(8);
    header.writeUInt32BE(data.length);
    header.write(name, 4);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([header.subarray(4), data])));
    return Buffer.concat([header, data, crc]);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.alloc(width * 3 + 1, 0x90);
  row[0] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function checkCoverDatabase(databasePath) {
  const database = new DatabaseSync(databasePath, { readOnly: true });
  try {
    assert.equal(database.prepare('PRAGMA user_version').get().user_version, 6);
    assert.equal(database.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.deepEqual(database.prepare('PRAGMA foreign_key_check').all(), []);
    assert.equal(database.prepare('SELECT count(*) AS total FROM media_cover').get().total, 1);
    assert.equal(database.prepare('SELECT count(*) AS total FROM personal_cover').get().total, 0);
  } finally {
    database.close();
  }
  console.log('SQLite schema v6, image lifecycle, integrity and foreign keys verified');
}

export async function checkCoverWebview({ evaluate, phase, validationPath, processId, seedPath }) {
  const invoke = (command, request) =>
    evaluate(
      async ({ command, request }) => {
        try {
          const result = await window.__TAURI_INTERNALS__.invoke(
            command,
            request === undefined ? {} : { request },
          );
          if (result instanceof ArrayBuffer) {
            const bytes = new Uint8Array(result);
            return { jpeg: bytes[0] === 255 && bytes[1] === 216, size: result.byteLength };
          }
          return { result };
        } catch (error) {
          return { error };
        }
      },
      { command, request },
    );
  async function result(command, request) {
    const outcome = await invoke(command, request);
    assert.ok(!outcome.error, `${command} failed: ${JSON.stringify(outcome.error)}`);
    return outcome.result;
  }
  async function rejects(command, request, code) {
    const outcome = await invoke(command, request);
    assert.equal(outcome.error?.code, code, `${command}: ${JSON.stringify(outcome)}`);
  }
  async function rawJpeg(command, request) {
    const outcome = await invoke(command, request);
    assert.equal(outcome.jpeg, true, `${command} did not return a raw ArrayBuffer JPEG`);
    assert.ok(outcome.size > 2 && outcome.size <= 500 * 1024);
  }
  async function select(target, expected, path) {
    const request = invoke('prepare_cover', { target, expected });
    const args = ['-NoProfile', '-File', pickerScript, '-VaultProcessId', processId];
    if (path) args.push('-Selection', path);
    const [outcome] = await Promise.all([request, launch('pwsh', args, { timeout: 14000 })]);
    return outcome;
  }
  const input = {
    title,
    description: null,
    release_date: null,
    end_date: null,
    release_state: 'COMPLETE',
    genres: [],
    details: { media_type: 'BOOK' },
  };
  const state = await result('get_profile_state');

  if (phase === 'restart') {
    const page = await result('list_catalog', {
      query: { title, media_type: null, release_state: null, genre: null, page: 0, size: 10 },
    });
    const [media] = page.items;
    assert.equal(page.total, 1);
    assert.ok(media.shared_cover);
    assert.ok(media.personal_cover);
    await rawJpeg('read_cover', {
      media_id: media.id,
      scope: 'personal',
      revision: media.personal_cover.revision,
      expected: state.active,
    });
    const updated = await result('update_personal_cover', {
      entry_id: media.my_tracking.entry_id,
      expected: state.active,
      cover: { kind: 'remove' },
    });
    assert.equal(updated.personal_cover, null);
    assert.deepEqual(updated.shared_cover, media.shared_cover);
    console.log('Both covers survived restart, then personal removal restored the shared cover');
    return;
  }

  const profile = await result('create_profile', { name: 'Cover A', expected: null });
  const expected = profile.active;
  if (seedPath) {
    await rejects(
      'prepare_cover',
      { target: { kind: 'create_catalog' }, expected: null },
      'stale_context',
    );
    await rejects('read_prepared_cover', { token: randomUUID() }, 'cover_token_unavailable');
    await result('discard_prepared_cover', { token: randomUUID() });
    const { media } = await result('create_and_add_to_library', { input, expected });
    const unavailableToken = randomUUID();
    const replacement = { kind: 'replace', token: unavailableToken };
    await rejects('create_media', { input, cover: replacement }, 'cover_token_unavailable');
    await rejects(
      'create_and_add_to_library',
      { input, expected, cover: { token: unavailableToken, scope: 'shared' } },
      'cover_token_unavailable',
    );
    await rejects(
      'update_media',
      { id: media.id, input, cover: replacement },
      'cover_token_unavailable',
    );
    await rejects(
      'update_personal_cover',
      { entry_id: media.my_tracking.entry_id, expected, cover: replacement },
      'cover_token_unavailable',
    );
    const jpeg = await evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 2;
      canvas.height = 3;
      canvas.getContext('2d').fillRect(0, 0, 2, 3);
      return canvas.toDataURL('image/jpeg').split(',')[1];
    });
    const binary = (uuid) => Buffer.from(uuid.replaceAll('-', ''), 'hex');
    const database = new DatabaseSync(seedPath);
    try {
      const bytes = Buffer.from(jpeg, 'base64');
      database.exec('BEGIN IMMEDIATE');
      database
        .prepare('INSERT INTO media_cover VALUES (?, ?, 2, 3, ?)')
        .run(binary(media.id), binary(randomUUID()), bytes);
      database
        .prepare('INSERT INTO personal_cover VALUES (?, ?, 2, 3, ?)')
        .run(binary(media.my_tracking.entry_id), binary(randomUUID()), bytes);
      database.exec('COMMIT');
    } finally {
      database.close();
    }
    const updated = await result('get_media', { id: media.id });
    await rawJpeg('read_cover', {
      media_id: media.id,
      scope: 'shared',
      revision: updated.shared_cover.revision,
      expected: null,
    });
    await rawJpeg('read_cover', {
      media_id: media.id,
      scope: 'personal',
      revision: updated.personal_cover.revision,
      expected,
    });
    console.log(
      'Verified native cover ACL, replacement request shapes and binary IPC with SQLite fixtures',
    );
    return;
  }
  const portraitPath = join(validationPath, 'portrait.png');
  const landscapePath = join(validationPath, 'landscape.png');
  const invalidPath = join(validationPath, 'invalid.png');
  await Promise.all([
    writeFile(portraitPath, png(2, 3)),
    writeFile(landscapePath, png(3, 2)),
    writeFile(invalidPath, 'Not an image'),
  ]);
  const target = { kind: 'create_catalog' };
  assert.equal((await select(target, expected)).result, null);
  assert.equal(
    (await select(target, expected, invalidPath)).error?.code,
    'cover_unsupported_format',
  );
  const selected = (await select(target, expected, portraitPath)).result;
  assert.ok(selected?.token);
  assert.deepEqual([selected.width, selected.height], [2, 3]);
  await rawJpeg('read_prepared_cover', { token: selected.token });
  const cover = { kind: 'replace', token: selected.token };
  await rejects(
    'create_and_add_to_library',
    {
      input,
      expected,
      cover: { token: selected.token, scope: 'personal' },
    },
    'cover_token_unavailable',
  );
  await rejects('create_media', { input: { ...input, title: '' }, cover }, 'invalid_field');
  const media = await result('create_media', { input, cover });
  assert.deepEqual([media.shared_cover.width, media.shared_cover.height], [2, 3]);
  await rejects('read_prepared_cover', { token: selected.token }, 'cover_token_unavailable');
  await rawJpeg('read_cover', {
    media_id: media.id,
    scope: 'shared',
    revision: media.shared_cover.revision,
    expected: null,
  });

  const { media: member } = await result('add_to_library', { id: media.id, expected });
  const entry_id = member.my_tracking.entry_id;
  const personalTarget = { kind: 'edit_personal', entry_id };
  const personal = (await select(personalTarget, expected, landscapePath)).result;
  assert.ok(personal?.token);
  const updated = await result('update_personal_cover', {
    entry_id,
    expected,
    cover: { kind: 'replace', token: personal.token },
  });
  assert.deepEqual([updated.personal_cover.width, updated.personal_cover.height], [3, 2]);
  const readPersonal = {
    media_id: media.id,
    scope: 'personal',
    revision: updated.personal_cover.revision,
    expected,
  };
  await rawJpeg('read_cover', readPersonal);
  const unused = (await select(personalTarget, expected, landscapePath)).result;
  await result('discard_prepared_cover', { token: unused.token });
  await rejects('read_prepared_cover', { token: unused.token }, 'cover_token_unavailable');

  const second = await result('create_profile', { name: 'Cover B', expected });
  const profileB = second.profiles.find((item) => item.name === 'Cover B').id;
  const other = await result('select_profile', { profile_id: profileB, expected: second.active });
  await rejects('read_cover', readPersonal, 'stale_context');
  assert.equal((await result('get_media', { id: media.id })).personal_cover, null);
  const sharedEditTarget = { kind: 'edit_catalog', media_id: media.id };
  const sharedReplacement = (await select(sharedEditTarget, other.active, portraitPath)).result;
  assert.ok(sharedReplacement?.token);
  const updatedByOtherProfile = await result('update_media', {
    id: media.id,
    input,
    cover: { kind: 'replace', token: sharedReplacement.token },
  });
  assert.notEqual(updatedByOtherProfile.shared_cover.revision, media.shared_cover.revision);
  await result('select_profile', { profile_id: expected.profile_id, expected: other.active });
  console.log(
    'Real Windows picker, cancellation, bounded JPEG IPC, token scope and profile isolation verified',
  );
}
