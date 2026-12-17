import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

export function checkL75Database(path) {
  const database = new DatabaseSync(path, { readOnly: true });
  try {
    assert.equal(database.prepare('PRAGMA user_version').get().user_version, 8);
    assert.equal(database.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.deepEqual(database.prepare('PRAGMA foreign_key_check').all(), []);
    const profiles = database.prepare('SELECT count(*) AS total FROM profile').get().total;
    assert.equal(profiles, 2);
    const rows = database
      .prepare(
        `SELECT profile.name, media.title, library_entry.status, library_entry.chapter
         FROM library_entry
         JOIN profile ON profile.id = profile_id
         JOIN media ON media.id = media_id
         ORDER BY profile.name`,
      )
      .all();
    assert.deepEqual(
      rows.map(({ name, title, status, chapter }) => [name, title, status, chapter]),
      [
        ['L75 profile A', 'Native fantasy series', 'IN_PROGRESS', 14],
        ['L75 profile B', 'Native fantasy series', 'IN_PROGRESS', 29],
      ],
    );
  } finally {
    database.close();
  }
  console.log(
    'SQLite schema v8, integrity, foreign keys and per-profile chapter tracking verified',
  );
}

export async function checkL75Webview({ evaluate, waitFor, phase }) {
  const message = await evaluate(async (phase) => {
    const invoke = (command, request) =>
      window.__TAURI_INTERNALS__
        .invoke(command, request === undefined ? {} : { request })
        .catch((reason) => {
          throw new Error(`${command} failed: ${JSON.stringify(reason)}`);
        });
    const check = (condition, message) => {
      if (!condition) throw new Error(message);
    };
    const catalog = (genre = null) =>
      invoke('list_catalog', {
        query: {
          title: null,
          media_type: null,
          release_state: null,
          missing_release_state: false,
          genre,
          page: 0,
          size: 50,
        },
      });
    const library = (expected, genre = null) =>
      invoke('list_library', {
        expected,
        query: { genre, title: null, media_type: null, status: null, page: 0, size: 50 },
      });
    const input = (title, format = 'SERIES') => ({
      title,
      original_title: null,
      description: null,
      release_date: { precision: 'year', year: 2020 },
      end_date: null,
      release_state: format === 'SERIES' ? 'ONGOING' : null,
      genres: ['FANTASY'],
      details: {
        media_type: 'MANGA',
        format,
        authors: ['Native QA'],
        illustrators: [],
        chapters_count: format === 'SERIES' ? 100 : null,
        volume_count: null,
        demographic: null,
      },
    });
    const state = await invoke('get_profile_state');
    if (phase === 'restart') {
      check(state.profiles.length === 2, 'Both profiles must survive restart');
      const { active } = await invoke('select_profile', {
        profile_id: state.profiles.find(({ name }) => name === 'L75 profile A').id,
        expected: state.active,
      });
      const own = await library(active);
      check(
        own.total === 1 && own.items[0].my_tracking.progress.chapter === 14,
        'The active profile lost its persisted progress after returning to Series',
      );
      const dashboard = await invoke('get_dashboard', { expected: active, limit: 3 });
      check(
        dashboard.total === 1 &&
          dashboard.in_progress.length === 1 &&
          dashboard.in_progress[0].my_tracking.progress.chapter === 14,
        'Dashboard did not restore the series progress after restart',
      );
      return 'Profile data, restored progress, and Dashboard summary survived restart';
    }

    check(state.profiles.length === 0 && state.active === null, 'Expected empty isolated storage');
    const { active: first } = await invoke('create_profile', {
      name: 'L75 profile A',
      expected: null,
    });
    const original = input('Native fantasy series');
    const review = await invoke('review_identity', {
      action: { kind: 'create_catalog' },
      input: original,
      expected: first,
    });
    const created = await invoke('confirm_identity', {
      action: { kind: 'create_catalog' },
      input: original,
      expected: first,
      token: review.token,
      decision: { kind: 'save_distinct' },
    });
    const id = created.id;
    const added = await invoke('add_to_library', { id, expected: first });
    const entryA = added.media.my_tracking.entry_id;
    await invoke('update_library_tracking', {
      expected: first,
      entry_id: entryA,
      change: { kind: 'status', status: 'IN_PROGRESS' },
    });
    await invoke('update_library_tracking', {
      expected: first,
      entry_id: entryA,
      change: { kind: 'progress', progress: { kind: 'chapter', chapter: 14 } },
    });

    const { active: second } = await invoke('create_profile', {
      name: 'L75 profile B',
      expected: first,
    });
    const addedB = await invoke('add_to_library', { id, expected: second });
    const entryB = addedB.media.my_tracking.entry_id;
    await invoke('update_library_tracking', {
      expected: second,
      entry_id: entryB,
      change: { kind: 'status', status: 'IN_PROGRESS' },
    });
    await invoke('update_library_tracking', {
      expected: second,
      entry_id: entryB,
      change: { kind: 'progress', progress: { kind: 'chapter', chapter: 29 } },
    });
    let activeB = second;
    const genreResults = await library(activeB, 'FANTASY');
    check(
      genreResults.total === 1 && genreResults.items[0].id === id,
      'Library Genre filter missed a match',
    );
    check(
      (await library(activeB, 'HORROR')).total === 0,
      'Library Genre filter returned a non-match',
    );
    check(
      (await catalog('FANTASY')).items.some((item) => item.id === id),
      'Catalog Genre filter missed a match',
    );

    const oneShot = input('Native fantasy series', 'ONE_SHOT');
    const editReview = await invoke('review_identity', {
      action: { kind: 'edit', id },
      input: oneShot,
      expected: activeB,
    });
    check(
      editReview.removed_fields.includes('progress_dormant'),
      'Format review did not disclose dormant progress across profiles',
    );
    await invoke('confirm_identity', {
      action: { kind: 'edit', id },
      input: oneShot,
      expected: activeB,
      token: editReview.token,
      decision: { kind: 'save_distinct' },
    });
    const { active: activeA } = await invoke('select_profile', {
      profile_id: first.profile_id,
      expected: activeB,
    });
    const dormantA = await library(activeA, 'FANTASY');
    const { active: refreshedB } = await invoke('select_profile', {
      profile_id: second.profile_id,
      expected: activeA,
    });
    activeB = refreshedB;
    const dormantB = await library(activeB, 'FANTASY');
    check(
      dormantA.total === 1 &&
        dormantA.items[0].my_tracking.status === 'IN_PROGRESS' &&
        dormantA.items[0].my_tracking.progress === null &&
        dormantB.items[0].my_tracking.status === 'IN_PROGRESS' &&
        dormantB.items[0].my_tracking.progress === null,
      'One-shot conversion did not preserve status and hide incompatible active progress',
    );
    const { active: dashboardContextA } = await invoke('select_profile', {
      profile_id: first.profile_id,
      expected: activeB,
    });
    const dashboardA = await invoke('get_dashboard', {
      expected: dashboardContextA,
      limit: 3,
    });
    const { active: dashboardContextB } = await invoke('select_profile', {
      profile_id: second.profile_id,
      expected: dashboardContextA,
    });
    activeB = dashboardContextB;
    const dashboardB = await invoke('get_dashboard', { expected: activeB, limit: 3 });
    check(
      dashboardA.in_progress.length === 1 && dashboardB.in_progress.length === 1,
      'Dashboard lost status summaries when progress became dormant',
    );

    const series = input('Native fantasy series', 'SERIES');
    const restoreReview = await invoke('review_identity', {
      action: { kind: 'edit', id },
      input: series,
      expected: activeB,
    });
    await invoke('confirm_identity', {
      action: { kind: 'edit', id },
      input: series,
      expected: activeB,
      token: restoreReview.token,
      decision: { kind: 'save_distinct' },
    });
    const { active: restoredContextA } = await invoke('select_profile', {
      profile_id: first.profile_id,
      expected: activeB,
    });
    const restoredA = await library(restoredContextA);
    const { active: restoredContextB } = await invoke('select_profile', {
      profile_id: second.profile_id,
      expected: restoredContextA,
    });
    activeB = restoredContextB;
    const restoredB = await library(activeB);
    check(
      restoredA.items[0].my_tracking.progress.chapter === 14 &&
        restoredB.items[0].my_tracking.progress.chapter === 29,
      'Returning to Series did not restore independent profile progress',
    );

    const duplicateInput = input(' Native fantasy series ');
    const candidates = await invoke('review_identity', {
      action: { kind: 'create_catalog' },
      input: duplicateInput,
      expected: activeB,
    });
    check(
      candidates.candidates.some((candidate) => candidate.id === id),
      'Manual identity review did not offer the normalized matching title',
    );
    const reused = await invoke('confirm_identity', {
      action: { kind: 'create_catalog' },
      input: duplicateInput,
      expected: activeB,
      token: candidates.token,
      decision: { kind: 'reuse', id },
    });
    check(
      reused.id === id && (await catalog()).total === 1,
      'Identity confirmation created a duplicate',
    );
    return 'Manual identity review, Genre filters, dormant multi-profile progress, and Dashboard verified';
  }, phase);
  console.log(message);
  if (phase === 'restart') {
    await waitFor(
      () =>
        location.pathname.endsWith('/dashboard') &&
        document.querySelector('main')?.textContent.includes('Native fantasy series'),
      null,
      'Dashboard did not show persisted series after restart',
    );
  }
}
