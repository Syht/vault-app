import assert from 'node:assert/strict';

export function checkDashboardDatabase(database) {
  const rows = database
    .prepare(
      `SELECT profile.name, media.title, library_entry.status, library_entry.chapter
     FROM library_entry JOIN profile ON profile.id = profile_id JOIN media ON media.id = media_id
     ORDER BY media.title`,
    )
    .all();
  assert.deepEqual(
    rows.map(({ name, title, status, chapter }) => [name, title, status, chapter]),
    ['Alpha', 'Beta', 'Gamma', 'Zulu'].map((suffix) => [
      'Dashboard A',
      'Check ' + suffix,
      'IN_PROGRESS',
      17,
    ]),
  );
}

export async function checkDashboardWebview({ evaluate, waitFor, phase }) {
  const message = await evaluate(async (phase) => {
    const invoke = (command, request) =>
      window.__TAURI_INTERNALS__.invoke(command, request === undefined ? {} : { request });
    const check = (condition, message) => {
      if (!condition) throw new Error(message);
    };
    const dashboard = (expected, limit = 3) => invoke('get_dashboard', { expected, limit });
    const status = (summary, value) =>
      summary.by_status.find(({ status }) => status === value)?.count;
    const state = await invoke('get_profile_state');
    if (phase === 'restart') {
      const current = await dashboard(state.active);
      check(
        current.total === 4 && current.in_progress.length === 3,
        'Dashboard did not survive restart',
      );
      check(current.in_progress[0].input.title === 'Check Alpha', 'Unexpected persisted order');
      return 'Dashboard summaries persisted and remained ordered';
    }
    check(!state.active, 'Expected a fresh database');
    const { active: first } = await invoke('create_profile', {
      name: 'Dashboard A',
      expected: null,
    });
    const empty = await dashboard(first);
    check(
      empty.total === 0 &&
        empty.by_status.length === 4 &&
        empty.by_media_type.length === 6 &&
        empty.by_status.every(({ count }) => count === 0) &&
        empty.by_media_type.every(({ count }) => count === 0),
      'Incomplete empty summary',
    );
    for (const suffix of ['Zulu', 'Gamma', 'Alpha', 'Beta']) {
      const { media } = await invoke('create_and_add_to_library', {
        expected: first,
        input: {
          title: 'Check ' + suffix,
          description: null,
          release_date: null,
          end_date: null,
          release_state: 'COMPLETE',
          genres: [],
          details: {
            media_type: 'MANGA',
            format: 'SERIES',
            authors: [],
            illustrators: [],
            chapters_count: 100,
            volume_count: null,
            demographic: null,
          },
        },
      });
      const entry_id = media.my_tracking.entry_id;
      await invoke('update_library_tracking', {
        expected: first,
        entry_id,
        change: { kind: 'status', status: 'IN_PROGRESS' },
      });
      await invoke('update_library_tracking', {
        expected: first,
        entry_id,
        change: { kind: 'progress', progress: { kind: 'chapter', chapter: 17 } },
      });
    }
    for (const limit of [null, 0, 13, 1.5, '3']) {
      const error = await dashboard(first, limit).then(
        () => null,
        (reason) => reason,
      );
      check(error?.code === 'invalid_request', 'Invalid dashboard limit was accepted');
    }
    const missing = await invoke('get_dashboard', { expected: first }).then(
      () => null,
      (reason) => reason,
    );
    check(missing?.code === 'invalid_request', 'Missing dashboard limit was accepted');
    for (const [limit, count] of [
      [1, 1],
      [4, 4],
      [12, 4],
    ]) {
      const summary = await dashboard(first, limit);
      check(
        summary.total === 4 && summary.in_progress.length === count,
        'Adaptive limit was ignored',
      );
    }
    const populated = await dashboard(first);
    check(
      populated.total === 4 &&
        status(populated, 'IN_PROGRESS') === 4 &&
        populated.by_media_type.find(({ media_type }) => media_type === 'MANGA')?.count === 4,
      'Dashboard summary totals do not reconcile',
    );
    check(
      populated.in_progress.map((work) => work.input.title).join(',') ===
        'Check Alpha,Check Beta,Check Gamma',
      'Dashboard did not return the first three works in stable order',
    );
    check(
      populated.in_progress.every((work) => work.my_tracking.progress.chapter === 17),
      'Missing exact progress',
    );
    const { active: second } = await invoke('create_profile', {
      name: 'Dashboard B',
      expected: first,
    });
    check((await dashboard(second)).total === 0, 'Another profile inherited summary data');
    const { active: returned } = await invoke('select_profile', {
      profile_id: first.profile_id,
      expected: second,
    });
    for (const stale of [first, second]) {
      const error = await dashboard(stale).then(
        () => null,
        (reason) => reason,
      );
      check(error?.code === 'stale_context', 'Obsolete generation was accepted');
    }
    check((await dashboard(returned)).total === 4, 'Returning profile lost its data');
    return 'Dashboard IPC, counts, order, exact progress, and profile generations verified';
  }, phase);
  console.log(message);
  if (phase === 'restart') {
    await waitFor(
      () =>
        location.pathname.endsWith('/dashboard') &&
        document.querySelector('main')?.textContent.includes('Chapter 17'),
      null,
      'Dashboard did not become the populated startup page',
    );
  }
}
