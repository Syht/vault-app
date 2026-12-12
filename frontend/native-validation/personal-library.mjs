import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';

const [phase, port, databasePath] = process.argv.slice(2);
const originalTitle = 'Native 100% library specimen';
const ownTitle = 'Native personal library book';

function checkDatabase() {
  const database = new DatabaseSync(databasePath, { readOnly: true });
  try {
    assert.equal(database.prepare('PRAGMA user_version').get().user_version, 3);
    assert.equal(database.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.deepEqual(database.prepare('PRAGMA foreign_key_check').all(), []);
    assert.deepEqual(
      database
        .prepare(
          'SELECT profile.name, media.title FROM library_entry JOIN profile ON profile.id = profile_id JOIN media ON media.id = media_id',
        )
        .all()
        .map((row) => [row.name, row.title]),
      [['Native profile A', ownTitle]],
    );
    assert.equal(database.prepare('SELECT count(*) AS total FROM media').get().total, 2);
  } finally {
    database.close();
  }
  console.log('SQLite schema v3, integrity, foreign keys and persisted membership verified');
}

async function checkWebview() {
  const response = await fetch(`http://127.0.0.1:${port}/json/list`);
  assert.ok(response.ok, 'Could not list local WebView targets');
  const target = (await response.json()).find((candidate) =>
    /^https?:\/\/tauri\.localhost\//.test(candidate.url),
  );
  assert.ok(target, 'The local Tauri WebView did not load');
  const debuggerUrl = new URL(target.webSocketDebuggerUrl);
  assert.equal(debuggerUrl.origin, `ws://127.0.0.1:${port}`);
  const socket = new WebSocket(debuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(new Error('Could not open the WebView socket')), {
      once: true,
    });
  });
  let nextId = 0;
  const pending = new Map();
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    const resolve = pending.get(message.id);
    if (resolve) {
      pending.delete(message.id);
      resolve(message);
    }
  });
  async function evaluate(callback, args) {
    const id = ++nextId;
    const response = await new Promise((resolve) => {
      pending.set(id, resolve);
      socket.send(
        JSON.stringify({
          id,
          method: 'Runtime.evaluate',
          params: {
            expression: `(${callback.toString()})(${JSON.stringify(args)})`,
            awaitPromise: true,
            returnByValue: true,
            userGesture: true,
          },
        }),
      );
    });
    assert.ok(!response.error, JSON.stringify(response.error));
    const { exceptionDetails, result } = response.result;
    assert.ok(!exceptionDetails, result.description ?? JSON.stringify(exceptionDetails));
    return result.value;
  }
  async function waitFor(callback, args, description) {
    const end = Date.now() + 10000;
    while (Date.now() < end) {
      if (await evaluate(callback, args)) return;
      await delay(100);
    }
    throw new Error(description);
  }
  await waitFor(
    () => typeof window.__TAURI_INTERNALS__?.invoke === 'function',
    null,
    'Tauri invoke unavailable',
  );

  const result = await evaluate(
    async ({ phase, originalTitle, ownTitle }) => {
      const invoke = (command, request) =>
        window.__TAURI_INTERNALS__.invoke(command, request === undefined ? {} : { request });
      const check = (condition, message) => {
        if (!condition) throw new Error(message);
      };
      async function rejects(command, request, code) {
        const error = await invoke(command, request).then(
          () => null,
          (reason) => reason,
        );
        check(error?.code === code, `${command}: expected ${code}, got ${JSON.stringify(error)}`);
      }

      const query = { title: null, media_type: null, page: 0, size: 10 };
      const list = (expected, filters) =>
        invoke('list_library', { expected, query: { ...query, ...filters } });
      const get = (id) => invoke('get_media', { id });
      const state = await invoke('get_profile_state');
      const catalog = () =>
        invoke('list_catalog', {
          query: { ...query, genre: null, release_state: null },
        });

      if (phase === 'restart') {
        check(
          state.profiles.length === 1 &&
            state.profiles[0].name === 'Native profile A' &&
            state.active?.profile_id === state.profiles[0].id,
          'Fallback profile did not survive restart',
        );
        const library = await list(state.active);
        check(
          library.total === 1 && library.items[0].input.title === ownTitle,
          'Membership did not survive restart',
        );
        const all = await catalog();
        const shared = all.items.find((item) => item.input.title === originalTitle);
        check(
          all.total === 2 && shared && !shared.in_my_library && !shared.referenced_by_library,
          'Shared catalog or flags did not survive restart',
        );
        return 'Profile, shared catalog and personal library survived restart';
      }

      check(
        state.profiles.length === 0 && state.active === null && (await catalog()).total === 0,
        'Expected an empty, isolated database',
      );
      const { active: a } = await invoke('create_profile', {
        name: 'Native profile A',
        expected: null,
      });
      check((await list(a)).total === 0, 'New profile should have an empty library');
      const input = {
        title: originalTitle,
        description: 'Original shared metadata',
        release_date: '2024-02-29',
        end_date: null,
        release_state: 'COMPLETE',
        genres: [],
        details: {
          media_type: 'FILM',
          director: null,
          duration: 0,
          box_office: null,
          budget: null,
          saga: null,
        },
      };
      const { id } = await invoke('create_media', { input });
      const add = (expected) => invoke('add_to_library', { id, expected });
      const createAndAdd = (newInput, expected) =>
        invoke('create_and_add_to_library', { input: newInput, expected });
      const modified = { ...input, description: 'Must not overwrite shared metadata' };
      const reused = await add(a);
      check(
        reused.outcome === 'reused' &&
          reused.media.id === id &&
          reused.media.in_my_library &&
          reused.media.referenced_by_library,
        'Add did not reuse the work',
      );
      check((await add(a)).outcome === 'already_present', 'Repeat add did not detect membership');
      const duplicate = await createAndAdd(modified, a);
      check(
        duplicate.outcome === 'already_present' &&
          duplicate.media.id === id &&
          duplicate.media.input.description === input.description,
        'Duplicate changed shared metadata',
      );

      const book = {
        ...input,
        title: ownTitle,
        details: { media_type: 'BOOK', author: null, edition: null, page_count: null },
      };
      const created = await createAndAdd(book, a);
      check(
        created.outcome === 'created' && created.media.id !== id && created.media.in_my_library,
        'Create and add did not create a personal member',
      );
      const filtered = await list(a, { title: '%', media_type: 'FILM', size: 1 });
      check(
        filtered.total === 1 && filtered.items.length === 1 && filtered.items[0].id === id,
        'Literal search or type filter returned the wrong work',
      );
      check((await list(a, { size: 1, page: 1 })).items.length === 1, 'Second page was empty');
      check((await list(a, { size: 1, page: 2 })).items.length === 0, 'Third page was not empty');

      const { active: b } = await invoke('create_profile', {
        name: 'Native profile B',
        expected: a,
      });
      check((await list(b)).total === 0, 'The second profile inherited a library');
      const forB = await get(id);
      check(
        !forB.in_my_library && forB.referenced_by_library,
        'Catalog flags did not follow profile',
      );
      await rejects('delete_media', { id }, 'media_referenced');
      await rejects('list_library', { expected: a, query }, 'stale_context');
      await rejects('add_to_library', { id, expected: a }, 'stale_context');
      await rejects('create_and_add_to_library', { input: modified, expected: a }, 'stale_context');
      await rejects('remove_from_library', { id, expected: a }, 'stale_context');

      const reusedByB = await createAndAdd(modified, b);
      check(
        reusedByB.outcome === 'reused' &&
          reusedByB.media.id === id &&
          reusedByB.media.input.description === input.description,
        'Create-or-reuse changed shared metadata',
      );
      const { active: backToA } = await invoke('select_profile', {
        profile_id: a.profile_id,
        expected: b,
      });
      await invoke('remove_from_library', { id, expected: backToA });
      check((await list(backToA)).total === 1, 'Removal did not remove one membership');
      const afterRemoval = await get(id);
      check(
        !afterRemoval.in_my_library && afterRemoval.referenced_by_library,
        'Removal affected the other profile',
      );
      await rejects('delete_media', { id }, 'media_referenced');
      const { active: backToB } = await invoke('select_profile', {
        profile_id: b.profile_id,
        expected: backToA,
      });
      check((await list(backToB)).total === 1, 'The second profile lost its membership');
      const { active: fallback } = await invoke('delete_profile', {
        profile_id: b.profile_id,
        expected: backToB,
        confirmed: true,
      });
      const afterCascade = await get(id);
      check(
        fallback.profile_id === a.profile_id &&
          !afterCascade.in_my_library &&
          !afterCascade.referenced_by_library &&
          afterCascade.input.description === input.description,
        'Profile deletion did not clear the reference and preserve the shared work',
      );
      return 'All four library IPC commands, all outcomes, stale context, filtering and global reference protection verified';
    },
    { phase, originalTitle, ownTitle },
  );
  console.log(result);

  if (phase === 'restart') {
    await waitFor(
      (title) =>
        document.querySelector('main h1')?.textContent.trim() === 'My library' &&
        [...document.querySelectorAll('main .catalog-results a')].some((link) =>
          link.textContent.includes(title),
        ),
      ownTitle,
      'My library did not render the persisted work on startup',
    );
    await evaluate(() => document.querySelector('button[aria-label="List view"]').click());
    assert.equal(
      await evaluate(() => localStorage.getItem('vault.catalog.layout')),
      'list',
      'The list preference was not stored',
    );
    await evaluate(() => document.querySelector('nav a[href$="/catalog"]').click());
    await waitFor(
      () =>
        document.querySelector('main h1')?.textContent.trim() === 'Catalog' &&
        document.querySelector('main .catalog-results:not(.grid)'),
      null,
      'Catalog did not share the selected list layout',
    );
    const catalogPath = await evaluate(() => location.pathname);
    await waitFor(
      (title) =>
        [...document.querySelectorAll('main button')].some(
          (button) => button.getAttribute('aria-label') === `Add ${title} to my library`,
        ),
      originalTitle,
      'The quick add button was not rendered',
    );
    await evaluate((title) => {
      const button = [...document.querySelectorAll('main button')].find(
        (candidate) => candidate.getAttribute('aria-label') === `Add ${title} to my library`,
      );
      if (!button) throw new Error('The quick add button was not rendered');
      button.click();
    }, originalTitle);
    await waitFor(
      (title) =>
        [...document.querySelectorAll('.catalog-results li')].some(
          (row) => row.textContent.includes(title) && row.textContent.includes('In my library'),
        ),
      originalTitle,
      'Quick add did not refresh membership',
    );
    assert.equal(
      await evaluate(() => location.pathname),
      catalogPath,
      'Quick add left the catalog',
    );
    assert.ok(
      await evaluate(() => {
        const status = document.querySelector('main [role="status"]');
        return (
          status?.textContent.includes('Existing work added to your library.') &&
          status.getBoundingClientRect().height <= 1
        );
      }),
      'The quick add announcement was missing or occupied visible space',
    );
    await evaluate(async (title) => {
      const invoke = (command, request) =>
        window.__TAURI_INTERNALS__.invoke(command, request === undefined ? {} : { request });
      const { active: expected } = await invoke('get_profile_state');
      const { items } = await invoke('list_library', {
        expected,
        query: { title, media_type: null, page: 0, size: 10 },
      });
      if (items.length !== 1) throw new Error('Quick add did not persist membership');
      await invoke('remove_from_library', { id: items[0].id, expected });
    }, originalTitle);
    console.log('Real Windows quick add persisted membership without navigating');
    await evaluate(() => document.querySelector('nav a[href$="/library"]').click());
    await waitFor(
      (title) =>
        [...document.querySelectorAll('main .catalog-results a')].some((link) =>
          link.textContent.includes(title),
        ),
      ownTitle,
      'Persisted work was not rendered in the library',
    );
    await evaluate(
      (title) =>
        [...document.querySelectorAll('main .catalog-results a')]
          .find((link) => link.textContent.includes(title))
          .click(),
      ownTitle,
    );
    await waitFor(
      () =>
        document
          .querySelector('button[aria-describedby="delete-restriction"]')
          ?.matches('[aria-disabled="true"]:enabled') &&
        [...document.querySelectorAll('main button')].some(
          (button) => button.textContent.trim() === 'Remove from my library',
        ),
      null,
      'Personal removal or blocked shared delete was missing',
    );
    const focusedRestriction = await evaluate(() => {
      const deleteButton = document.querySelector('button[aria-describedby="delete-restriction"]');
      deleteButton.focus();
      if (document.activeElement !== deleteButton) return false;
      deleteButton.click();
      return (
        document.activeElement?.id === 'delete-restriction' &&
        !document.querySelector('main dialog[open]')
      );
    });
    assert.ok(focusedRestriction, 'Blocked delete did not focus its explanation');
    console.log('Real Windows library startup, shared list layout and blocked delete verified');
  }
  socket.close();
}

try {
  if (phase === 'database') {
    checkDatabase();
  } else {
    assert.ok(
      ['fresh', 'restart'].includes(phase) && /^\d+$/.test(port),
      'Invalid validation phase',
    );
    const deadline = setTimeout(() => {
      console.error('WebView2 validation timed out');
      process.exit(1);
    }, 35000);
    try {
      await checkWebview();
    } finally {
      clearTimeout(deadline);
    }
  }
} catch (error) {
  console.error(error);
  process.exit(1);
}
