import assert from 'node:assert/strict';
import { checkCurrentDatabase } from './database.mjs';
import { setTimeout as delay } from 'node:timers/promises';
import { checkDashboardDatabase, checkDashboardWebview } from './dashboard.mjs';
import { checkCoverDatabase, checkCoverWebview } from './covers.mjs';
import { checkL75Database, checkL75Webview } from './l75.mjs';

const [phase, port, suite, validationPath, processId, coverDatabasePath] = process.argv.slice(2);
const coverSuite = suite === 'covers' || suite === 'covers-ipc';
const originalTitle = 'Native 100% library specimen';
const ownTitle = 'Native personal library manga';

function checkDatabase(database) {
  assert.deepEqual(
    database
      .prepare(
        `SELECT profile.name, media.title, status, chapter, rating_half_points
        FROM library_entry JOIN profile ON profile.id = profile_id JOIN media ON media.id = media_id`,
      )
      .all()
      .map((row) => [row.name, row.title, row.status, row.chapter, row.rating_half_points]),
    [['Native profile A', ownTitle, 'IN_PROGRESS', 42, 18]],
  );
  assert.equal(database.prepare('SELECT count(*) AS total FROM media').get().total, 2);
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
  async function command(method, params = {}) {
    const id = ++nextId;
    const response = await new Promise((resolve) => {
      pending.set(id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    });
    assert.ok(!response.error, JSON.stringify(response.error));
    return response.result;
  }
  async function evaluate(callback, args) {
    const result = await command('Runtime.evaluate', {
      expression: `(${callback.toString()})(${JSON.stringify(args)})`,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    const { exceptionDetails, result: remoteResult } = result;
    assert.ok(!exceptionDetails, remoteResult.description ?? JSON.stringify(exceptionDetails));
    return remoteResult.value;
  }
  async function waitFor(callback, args, description) {
    const end = Date.now() + 10000;
    while (Date.now() < end) {
      if (await evaluate(callback, args)) return;
      await delay(100);
    }
    const diagnostics = await evaluate(() => ({
      href: location.href,
      title: document.title,
      readyState: document.readyState,
      language: document.documentElement.lang,
      heading: document.querySelector('main h1')?.textContent.trim(),
      tauriInternals: typeof window.__TAURI_INTERNALS__,
      invoke: typeof window.__TAURI_INTERNALS__?.invoke,
    }));
    throw new Error(
      `${description}; target ${target.url}; WebView state: ${JSON.stringify(diagnostics)}`,
    );
  }
  if (
    suite === 'l75' &&
    !(await evaluate(() => typeof window.__TAURI_INTERNALS__?.invoke === 'function', null))
  ) {
    // The native IPC suite can attach before the initial document is ready.
    await command('Page.navigate', { url: 'http://tauri.localhost/' });
  }
  await waitFor(
    () => typeof window.__TAURI_INTERNALS__?.invoke === 'function',
    null,
    'Tauri invoke unavailable',
  );

  // Restart assertions use English labels regardless of the Windows display language.
  if (phase === 'fresh' && (suite === 'library' || suite === 'dashboard')) {
    await evaluate(() => localStorage.setItem('vault.language', 'en'));
  }
  if (suite === 'dashboard') {
    try {
      await checkDashboardWebview({ evaluate, waitFor, phase });
    } finally {
      socket.close();
    }
    return;
  }
  if (suite === 'l75') {
    try {
      await checkL75Webview({ evaluate, waitFor, phase });
    } finally {
      socket.close();
    }
    return;
  }
  if (coverSuite) {
    try {
      await checkCoverWebview({
        evaluate,
        phase,
        validationPath,
        processId,
        seedPath: suite === 'covers-ipc' ? coverDatabasePath : undefined,
      });
    } finally {
      socket.close();
    }
    return;
  }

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
      const libraryQuery = { ...query, status: null };
      const list = (expected, filters) =>
        invoke('list_library', { expected, query: { ...libraryQuery, ...filters } });
      const get = (id) => invoke('get_media', { id });
      const track = (expected, entry_id, change) =>
        invoke('update_library_tracking', { expected, entry_id, change });
      const progress = (chapter) => ({ kind: 'progress', progress: { kind: 'chapter', chapter } });
      const rate = (rating_half_points) => ({ kind: 'rating', rating_half_points });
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
        const [manga] = library.items;
        check(
          library.total === 1 &&
            manga.input.title === ownTitle &&
            manga.my_tracking?.status === 'IN_PROGRESS' &&
            manga.my_tracking.progress?.kind === 'chapter' &&
            manga.my_tracking.progress.chapter === 42 &&
            manga.my_tracking.rating_half_points === 17 &&
            manga.average_rating_hundredths === 850,
          'Personal tracking or average did not survive restart',
        );
        const all = await catalog();
        const shared = all.items.find((item) => item.input.title === originalTitle);
        check(
          all.total === 2 &&
            shared &&
            !shared.in_my_library &&
            !shared.referenced_by_library &&
            shared.my_tracking === null &&
            shared.average_rating_hundredths === null,
          'Shared catalog or flags did not survive restart',
        );
        return 'Profile, shared catalog, personal tracking and average survived restart';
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
        release_date: { precision: 'day', year: 2024, month: 2, day: 29 },
        end_date: null,
        release_state: 'COMPLETE',
        genres: [],
        details: {
          media_type: 'FILM',
          directors: [],
          duration: 90,
        },
      };
      await rejects(
        'create_media',
        { input: { ...input, details: { ...input.details, duration: -1 } } },
        'invalid_field',
      );
      await rejects(
        'create_and_add_to_library',
        {
          input: { ...input, details: { ...input.details, duration: 0 } },
          expected: a,
        },
        'invalid_field',
      );
      check((await catalog()).total === 0, 'Invalid numeric input created a catalog work');
      await rejects(
        'create_and_add_to_library',
        { input: { ...input, details: { ...input.details, budget: '-0.001' } }, expected: a },
        'invalid_request',
      );
      const { id } = await invoke('create_media', { input });
      await rejects(
        'update_media',
        { id, input: { ...input, details: { ...input.details, box_office: '-1' } } },
        'invalid_request',
      );
      await rejects(
        'update_media',
        {
          id,
          input: { ...input, details: { ...input.details, duration: -1 } },
        },
        'invalid_field',
      );
      const validated = await invoke('get_media', { id });
      check(
        validated.input.details.duration === 90 && validated.input.release_date.day === 29,
        'Failed update changed the film duration or release date',
      );
      const add = (expected) => invoke('add_to_library', { id, expected });
      const createAndAdd = (newInput, expected) =>
        invoke('create_and_add_to_library', { input: newInput, expected });
      const modified = { ...input, description: 'Must not overwrite shared metadata' };
      const reviewReuse = async (expected) => {
        await rejects(
          'create_and_add_to_library',
          { input: modified, expected },
          'review_required',
        );
        const request = { action: { kind: 'create_library' }, input: modified, expected };
        const review = await invoke('review_identity', request);
        check(
          review.candidates.length === 1 && review.candidates[0].id === id,
          'Missing duplicate candidate',
        );
        return invoke('confirm_identity', {
          ...request,
          token: review.token,
          decision: { kind: 'reuse', id },
        });
      };
      const reused = await add(a);
      check(
        reused.outcome === 'reused' &&
          reused.media.id === id &&
          reused.media.in_my_library &&
          reused.media.referenced_by_library,
        'Add did not reuse the work',
      );
      check((await add(a)).outcome === 'already_present', 'Repeat add did not detect membership');
      const duplicate = await reviewReuse(a);
      check(
        duplicate.in_my_library &&
          duplicate.my_tracking.entry_id === reused.media.my_tracking.entry_id &&
          duplicate.id === id &&
          duplicate.input.description === input.description,
        'Duplicate changed shared metadata',
      );

      const manga = {
        ...input,
        title: ownTitle,
        details: {
          media_type: 'MANGA',
          format: 'SERIES',
          authors: [],
          illustrators: [],
          chapters_count: 0,
          volume_count: null,
          demographic: null,
        },
      };
      const created = await createAndAdd(manga, a);
      check(
        created.outcome === 'created' && created.media.id !== id && created.media.in_my_library,
        'Create and add did not create a personal member',
      );
      check(
        created.media.input.details.chapters_count === 0 &&
          created.media.input.details.volume_count === null,
        'Numeric validation did not preserve zero and absence',
      );
      const { my_tracking: initialManga } = created.media;
      check(
        initialManga?.status === 'TO_CONSUME' &&
          initialManga.progress === null &&
          initialManga.rating_half_points === null &&
          created.media.average_rating_hundredths === null,
        'New membership did not return empty tracking',
      );
      const mangaEntry = initialManga.entry_id;
      const filmEntry = reused.media.my_tracking.entry_id;
      const started = await track(a, mangaEntry, { kind: 'status', status: 'IN_PROGRESS' });
      check(started.my_tracking.status === 'IN_PROGRESS', 'Status update did not return tracking');
      const advanced = await track(a, mangaEntry, progress(42));
      check(
        advanced.my_tracking.progress?.kind === 'chapter' &&
          advanced.my_tracking.progress.chapter === 42,
        'Progress update did not return the saved chapter',
      );
      const rated = await track(a, mangaEntry, rate(17));
      check(
        rated.my_tracking.rating_half_points === 17 &&
          rated.my_tracking.progress?.chapter === 42 &&
          rated.average_rating_hundredths === 850,
        'Rating update did not preserve progress and return the shared average',
      );
      await rejects(
        'update_library_tracking',
        { expected: a, entry_id: filmEntry, change: progress(42) },
        'invalid_field',
      );
      await track(a, filmEntry, rate(15));
      const current = await list(a, { status: 'IN_PROGRESS', size: 1 });
      check(
        current.total === 1 && current.items[0].my_tracking.entry_id === mangaEntry,
        'The status filter did not scope count and rows to the same entry',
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
        !forB.in_my_library &&
          forB.referenced_by_library &&
          forB.my_tracking === null &&
          forB.average_rating_hundredths === 750,
        'Catalog flags did not follow profile',
      );
      await rejects('delete_media', { id }, 'media_referenced');
      await rejects('list_library', { expected: a, query: libraryQuery }, 'stale_context');
      await rejects('add_to_library', { id, expected: a }, 'stale_context');
      await rejects('create_and_add_to_library', { input: modified, expected: a }, 'stale_context');
      await rejects('remove_from_library', { id, expected: a }, 'stale_context');
      await rejects(
        'update_library_tracking',
        { expected: a, entry_id: mangaEntry, change: rate(20) },
        'stale_context',
      );
      await rejects(
        'update_library_tracking',
        { expected: b, entry_id: mangaEntry, change: rate(20) },
        'missing_library_entry',
      );

      const reusedByB = await reviewReuse(b);
      check(
        reusedByB.in_my_library &&
          reusedByB.my_tracking.entry_id !== filmEntry &&
          reusedByB.id === id &&
          reusedByB.input.description === input.description,
        'Create-or-reuse changed shared metadata',
      );
      const ratedByB = await track(b, reusedByB.my_tracking.entry_id, rate(16));
      check(
        ratedByB.my_tracking.rating_half_points === 16 &&
          ratedByB.average_rating_hundredths === 775,
        'The shared mean did not include both profiles',
      );
      const { my_tracking: trackingByB } = ratedByB;
      const cleared = await track(b, trackingByB.entry_id, rate(null));
      check(
        cleared.my_tracking.rating_half_points === null &&
          cleared.average_rating_hundredths === 750,
        'Clearing the rating did not preserve membership and recalculate the shared mean',
      );
      await track(b, trackingByB.entry_id, rate(16));
      const { active: backToA } = await invoke('select_profile', {
        profile_id: a.profile_id,
        expected: b,
      });
      await invoke('remove_from_library', { id, expected: backToA });
      check((await list(backToA)).total === 1, 'Removal did not remove one membership');
      const afterRemoval = await get(id);
      check(
        !afterRemoval.in_my_library &&
          afterRemoval.referenced_by_library &&
          afterRemoval.my_tracking === null &&
          afterRemoval.average_rating_hundredths === 800,
        'Removal affected the other profile',
      );
      const readded = (await add(backToA)).media.my_tracking;
      check(
        readded.entry_id !== filmEntry &&
          readded.status === 'TO_CONSUME' &&
          readded.rating_half_points === null,
        'Re-add revived the previous membership or rating',
      );
      await rejects(
        'update_library_tracking',
        { expected: backToA, entry_id: filmEntry, change: rate(20) },
        'missing_library_entry',
      );
      await invoke('remove_from_library', { id, expected: backToA });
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
          afterCascade.average_rating_hundredths === null &&
          afterCascade.input.description === input.description,
        'Profile deletion did not clear the reference and preserve the shared work',
      );
      return 'Library and tracking IPC, status filtering, stale context, remove/re-add and cross-profile averages verified';
    },
    { phase, originalTitle, ownTitle },
  );
  console.log(result);

  if (phase === 'restart') {
    await waitFor(
      () => document.querySelector('main h1')?.textContent.trim() === 'Dashboard',
      null,
      'Dashboard did not render on startup',
    );
    await evaluate(() => document.querySelector('nav a[href$="/library"]').click());
    await waitFor(
      (title) =>
        document.querySelector('main h1')?.textContent.trim() === 'My library' &&
        [...document.querySelectorAll('main .catalog-results a')].some((link) =>
          link.textContent.includes(title),
        ),
      ownTitle,
      'My library did not render the persisted work after navigation',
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
          status?.textContent.includes('Existing title added to your library.') &&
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
        query: { title, media_type: null, status: null, page: 0, size: 10 },
      });
      if (items.length !== 1) throw new Error('Quick add did not persist membership');
      await invoke('remove_from_library', { id: items[0].id, expected });
    }, originalTitle);
    console.log('Real Windows quick add persisted membership without navigating');
    await evaluate(() => document.querySelector('nav a[href$="/library"]').click());
    await waitFor(
      (title) => {
        const card = [
          ...document.querySelectorAll('main[aria-busy="false"] .catalog-results a'),
        ].find(
          (link) =>
            new URL(link.href).pathname.startsWith('/library/') &&
            link.querySelector('.card-title')?.textContent.trim() === title,
        );
        if (!card) return false;
        card.click();
        return true;
      },
      ownTitle,
      'Persisted work was not available to open in the library',
    );
    await waitFor(
      () =>
        document
          .querySelector('button[aria-describedby="delete-restriction"]')
          ?.matches('[aria-disabled="true"]:enabled') &&
        [...document.querySelectorAll('main button')].some(
          (button) =>
            button.getAttribute('aria-label') === 'Remove from library' && !button.disabled,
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

    await waitFor(
      () =>
        [...document.querySelectorAll('main h2')].some(
          (heading) => heading.textContent.trim() === 'My tracking',
        ) && document.querySelector('[role="slider"][aria-label="My rating"][aria-valuenow="8.5"]'),
      null,
      'My tracking did not display the persisted rating',
    );
    // Chapter 42 exceeds the known total of zero. Its delayed warning has its own live region.
    await waitFor(
      () =>
        document
          .querySelector('app-library-tracking .field-warning[role="status"]')
          ?.textContent.includes('Progress exceeds the known published total.'),
      null,
      'Missing progress warning for the persisted chapter',
    );
    await evaluate(() => {
      const rating = document.querySelector('[role="slider"][aria-label="My rating"]');
      rating.focus();
      rating.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    await waitFor(
      () =>
        document.querySelector('[role="slider"][aria-label="My rating"][aria-valuenow="9"]') &&
        document
          .querySelector('app-library-tracking .visually-hidden[role="status"]')
          ?.textContent.includes('Rating saved.'),
      null,
      'The native rating control did not save its half-point step',
    );
    console.log(
      'Real Windows tracking showed the progress warning, rendered the persisted rating and saved a keyboard change',
    );
  }
  socket.close();
}

try {
  if (phase === 'database') {
    const check = {
      library: checkDatabase,
      covers: checkCoverDatabase,
      'covers-ipc': checkCoverDatabase,
      dashboard: checkDashboardDatabase,
      l75: checkL75Database,
    };
    assert.ok(Object.hasOwn(check, suite), 'Unknown validation suite');
    checkCurrentDatabase(validationPath, check[suite]);
  } else {
    assert.ok(
      ['fresh', 'restart'].includes(phase) && /^\d+$/.test(port),
      'Invalid validation phase',
    );
    const deadline = setTimeout(
      () => {
        console.error('WebView2 validation timed out');
        process.exit(1);
      },
      coverSuite ? 100000 : 35000,
    );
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
