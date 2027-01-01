import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { Media, ProfileContext, SagaSummary, Tracking } from '../native/generated/contracts';
import { NativeClient } from '../native/native-client';
import { routes } from '../routes';
import { CatalogClient } from './catalog-client';
import { CoverClient } from './cover-client';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((success, failure) => {
    resolve = success;
    reject = failure;
  });
  return { promise, resolve, reject };
}

const alice = { profile_id: 'alice', generation: '1' };
const bob = { profile_id: 'bob', generation: '2' };
const entry: Tracking = {
  entry_id: 'first',
  status: 'IN_PROGRESS',
  progress: { kind: 'episode', season: 2, episode: 4 },
  rating_half_points: 14,
  personal_comment: 'Private note',
};

function work(id: string, tracking: Tracking | null = entry): Media {
  return {
    id,
    input: {
      title: 'Series ' + id,
      original_title: null,
      description: null,
      release_date: null,
      end_date: null,
      release_state: 'ONGOING',
      genres: [],
      details: {
        media_type: 'SERIES',
        episodes_count: 20,
        seasons_count: 2,
        creators: [],
        episode_duration: null,
      },
    },
    created_at: '2026-12-01T10:00:00Z',
    in_my_library: !!tracking,
    referenced_by_library: !!tracking,
    average_rating_hundredths: tracking?.rating_half_points
      ? tracking.rating_half_points * 50
      : null,
    my_tracking: tracking,
    shared_cover: null,
    personal_cover: null,
  };
}

function setup() {
  const active = signal<ProfileContext>(alice);
  const client = {
    get: vi.fn<CatalogClient['get']>().mockImplementation(async (id) => work(id)),
    update: vi.fn<CatalogClient['update']>(),
    listSagas: vi.fn<CatalogClient['listSagas']>().mockResolvedValue([]),
    listCollections: vi
      .fn<CatalogClient['listCollections']>()
      .mockResolvedValue([{ id: 'club', name: 'Club', work_count: 1, contains_entry: true }]),
    genres: vi.fn<CatalogClient['genres']>().mockResolvedValue([]),
    changeSaga: vi.fn<CatalogClient['changeSaga']>(),
    changeCollection: vi.fn<CatalogClient['changeCollection']>(),
    validateDraft: async () => [],
    list: async () => ({ items: [], total: 0 }),
    readSort: async () => [],
    updateTracking: vi.fn<CatalogClient['updateTracking']>(),
    updatePersonalCover: vi.fn<CatalogClient['updatePersonalCover']>(),
    add: vi.fn<CatalogClient['add']>(),
    removeFromLibrary: vi.fn<CatalogClient['removeFromLibrary']>().mockResolvedValue(undefined),
    delete: vi.fn<CatalogClient['delete']>().mockResolvedValue(undefined),
  };
  const sources = vi.fn<NativeClient['listExternalSources']>().mockResolvedValue([]);
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      { provide: CatalogClient, useValue: client },
      {
        provide: CoverClient,
        useValue: { acquire: () => ({ ready: Promise.resolve(null), release: vi.fn() }) },
      },
      {
        provide: NativeClient,
        useValue: {
          available: true,
          activeContext: active,
          activeProfile: () => ({ id: active().profile_id, name: active().profile_id }),
          getProfileState: async () => ({ active: active() }),
          listExternalSources: sources,
        },
      },
    ],
  });
  return { client, active, sources, router: TestBed.inject(Router) };
}

describe('routed work detail', () => {
  // The list mounted after deletion also closes its sort dialog on initialization.
  const originalClose = HTMLDialogElement.prototype.close;
  beforeAll(() => {
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
  });
  afterAll(() => {
    if (originalClose) HTMLDialogElement.prototype.close = originalClose;
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  });
  let harness: RouterTestingHarness;
  let api: ReturnType<typeof setup>;
  beforeEach(async () => {
    api = setup();
    harness = await RouterTestingHarness.create();
  });

  function root() {
    return harness.routeNativeElement!;
  }
  function find(selector: string) {
    const element = root().querySelector<HTMLElement>(selector);
    expect(element, selector).toBeTruthy();
    return element!;
  }
  async function settle() {
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
  }
  async function open(path: string) {
    await harness.navigateByUrl(path);
    await settle();
    expect(api.router.url).toBe(path);
  }
  it.each([
    ['catalog', 'Create a title'],
    ['library', 'Add a title'],
  ])('keeps the %s creation shortcut and query on lists and details', async (section, label) => {
    for (const suffix of ['', '/one']) {
      await open('/' + section + suffix + '?genre=DRAMA');
      const shortcut = find('a[href="/' + section + '/new?genre=DRAMA"]');
      expect(shortcut.getAttribute('aria-label')).toBe(label);
      expect(shortcut.title).toBe(label);
      expect(shortcut.textContent?.trim()).toBe('');
      expect(shortcut.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    }
  });

  function editEpisode() {
    const input = find('#tracking-episode') as HTMLInputElement;
    input.value = '5';
    input.dispatchEvent(new Event('input'));
    return input;
  }
  function rate() {
    find('[role=slider]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
  }

  it('keeps unsaved progress when only the query changes and reads are delayed', async () => {
    await open('/library/one?genre=DRAMA');
    const pending = deferred<Media>();
    api.client.get.mockReturnValue(pending.promise);
    editEpisode();
    await open('/library/one?genre=ACTION');
    expect(find('nav a').getAttribute('href')).toBe('/library?genre=ACTION');
    pending.resolve(work('one'));
    await settle();
    expect(find('main').getAttribute('aria-busy')).toBe('false');
    const value = (find('#tracking-episode') as HTMLInputElement).value;
    expect(api.client.get).toHaveBeenCalledTimes(1);
    expect(value).toBe('5');
  });

  it('keeps the original autosave deadline and pending intent across consecutive query changes', async () => {
    await open('/library/one');
    const pending = deferred<Media>();
    const progress = { kind: 'episode', season: 2, episode: 5 } as const;
    api.client.updateTracking.mockReturnValue(pending.promise);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const input = editEpisode();
      await vi.advanceTimersByTimeAsync(230);
      await open('/library/one?page=1');
      await vi.advanceTimersByTimeAsync(269);
      await open('/library/one?page=2');
      expect(find('#tracking-episode')).toBe(input);
      expect(api.client.updateTracking).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(api.client.updateTracking).toHaveBeenCalledExactlyOnceWith('first', alice, {
        kind: 'progress',
        progress,
      });
      await open('/library/one?page=3');
      expect(find('fieldset').getAttribute('aria-busy')).toBe('true');
      pending.resolve(work('one', { ...entry, progress }));
      await vi.advanceTimersByTimeAsync(550);
      await settle();
      expect(input.value).toBe('5');
      expect(api.client.updateTracking).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('refreshes scroll state without a notice change or manual rendering', async () => {
    await api.router.navigateByUrl('/library/one', { state: { randomListScroll: 50 } });
    await settle();
    await api.router.navigateByUrl('/library/one?page=2', { state: { randomListScroll: 350 } });
    await harness.fixture.whenStable();
    find('nav a').click();
    await vi.waitFor(() => expect(api.router.url).toBe('/library?page=2'));
    expect(api.router.lastSuccessfulNavigation()?.extras.state?.['randomListScroll']).toBe(350);
  });

  it('updates the return history and notices without discarding a pending draft', async () => {
    await api.router.navigateByUrl('/library/one', {
      state: { randomListScroll: 50 },
      info: 'library:reused:cover-ignored',
    });
    await settle();
    const notices = () => root().querySelectorAll('.work-management > [role=status]');
    expect(notices()).toHaveLength(1);
    expect(notices()[0].textContent).toContain('Existing title added to your library.');
    expect(notices()[0].textContent).toContain('The selected cover was not applied');
    const input = editEpisode();
    await api.router.navigateByUrl('/library/one?page=2', { state: { randomListScroll: 350 } });
    await settle();
    expect(notices()).toHaveLength(0);
    expect(find('#tracking-episode')).toBe(input);
    expect(input.value).toBe('5');
    expect(api.client.get).toHaveBeenCalledTimes(1);
    api.client.updateTracking.mockResolvedValue(
      work('one', {
        ...entry,
        progress: { kind: 'episode', season: 2, episode: 5 },
      }),
    );
    find('nav a').click();
    await vi.waitFor(() => expect(api.router.url).toBe('/library?page=2'));
    expect(api.router.lastSuccessfulNavigation()?.extras.state?.['randomListScroll']).toBe(350);
    expect(api.client.updateTracking).toHaveBeenCalledTimes(1);
  });

  it('retains the failed draft and retry action after changing the return query', async () => {
    await open('/library/one');
    api.client.updateTracking
      .mockRejectedValueOnce({ code: 'busy' })
      .mockResolvedValueOnce(
        work('one', { ...entry, progress: { kind: 'episode', season: 2, episode: 5 } }),
      );
    editEpisode().dispatchEvent(new Event('blur'));
    await settle();
    const retry = await vi.waitFor(() => find('fieldset [role=alert] + button'));
    await open('/library/one?page=2');
    expect(find('fieldset [role=alert] + button')).toBe(retry);
    retry.click();
    await settle();
    expect(api.client.updateTracking.mock.calls[1]).toEqual(
      api.client.updateTracking.mock.calls[0],
    );
    expect(api.client.updateTracking).toHaveBeenCalledTimes(2);
    expect(root().querySelector('fieldset [role=alert]')).toBeNull();
  });

  it('does not apply an earlier progress reply over a newer draft on the same detail', async () => {
    await open('/library/one');
    const first = deferred<Media>();
    const progress = { kind: 'episode', season: 2, episode: 5 } as const;
    api.client.updateTracking
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(work('one', { ...entry, progress }));
    const input = find('#tracking-episode') as HTMLInputElement;
    input.value = '3';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    await settle();
    editEpisode();
    await open('/library/one?page=2');
    first.resolve(work('one', { ...entry, progress: { ...progress, episode: 3 } }));
    await settle();
    expect(input.value).toBe('5');
    await open('/catalog/two');
    expect(api.client.updateTracking.mock.calls.map(([, , change]) => change)).toEqual([
      { kind: 'progress', progress: { ...progress, episode: 3 } },
      { kind: 'progress', progress },
    ]);
  });

  it('cancels the old draft timer when the same profile changes generation', async () => {
    await open('/library/one');
    api.client.get.mockResolvedValue(work('one', { ...entry, entry_id: 'new', progress: null }));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      editEpisode();
      api.active.set({ ...alice, generation: '3' });
      await settle();
      await vi.advanceTimersByTimeAsync(600);
      expect(api.client.get).toHaveBeenCalledTimes(2);
      expect((find('#tracking-episode') as HTMLInputElement).value).toBe('');
      expect(api.client.updateTracking).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not project a delayed rating onto the next work after leaving', async () => {
    const pending = deferred<Media>();
    api.client.updateTracking.mockReturnValueOnce(pending.promise);
    await open('/library/one');
    rate();
    await settle();
    expect(api.client.updateTracking).toHaveBeenCalledTimes(1);
    api.client.get.mockResolvedValue(
      work('two', { ...entry, entry_id: 'second', rating_half_points: 4, personal_comment: null }),
    );
    await open('/catalog/two');
    pending.resolve(work('one', { ...entry, rating_half_points: 15 }));
    await settle();
    expect(find('h1').textContent).toContain('Series two');
    expect(find('[role=slider]').getAttribute('aria-valuenow')).toBe('2');
    expect(root().textContent).not.toContain('Private note');
  });

  it('returns to the right collection after both route identifiers change', async () => {
    const pending = deferred<Awaited<ReturnType<CatalogClient['listCollections']>>>();
    api.client.listCollections.mockReturnValueOnce(pending.promise);
    await open('/collections/old/one');
    await open('/collections/club/two');
    pending.resolve([]);
    await settle();
    expect(api.router.url).toBe('/collections/club/two');
    expect(find('nav a').getAttribute('href')).toBe('/collections/club');
    expect(api.client.get).not.toHaveBeenCalledWith('one');
  });

  it('shows navigation feedback once and clears it on a profile reload', async () => {
    await api.router.navigateByUrl('/library/one', { info: 'library:reused:cover-ignored' });
    await settle();
    expect(root().querySelectorAll('.work-management > [role=status]')).toHaveLength(1);
    expect(find('.work-management > [role=status]').textContent).toContain(
      'The selected cover was not applied',
    );
    api.active.set(bob);
    await settle();
    expect(root().querySelectorAll('.work-management > [role=status]')).toHaveLength(0);
  });

  it('shows volume progress only for serialized comics', async () => {
    const comic = work('one', { ...entry, progress: { kind: 'volume', volume: 2 } });
    function edition(format: 'STANDALONE_ALBUM' | 'SERIES'): Media {
      return {
        ...comic,
        input: {
          ...comic.input,
          release_state: 'COMPLETE',
          details: {
            media_type: 'COMICS',
            format,
            writers: [],
            illustrators: [],
            colorists: [],
            publisher: null,
            volume_count: null,
          },
        },
      };
    }
    api.client.get
      .mockResolvedValueOnce(edition('STANDALONE_ALBUM'))
      .mockResolvedValue(edition('SERIES'));
    await open('/catalog/one');
    expect(find('#tracking-status')).toBeTruthy();
    expect(root().querySelector('input[type=number]')).toBeNull();
    await open('/library/one');
    expect((find('#tracking-volume') as HTMLInputElement).value).toBe('2');
    expect(api.client.updateTracking).not.toHaveBeenCalled();
  });

  for (const first of ['rating', 'cover'] as const) {
    it('preserves both changes when the ' + first + ' response arrives first', async () => {
      const covered = {
        ...work('one'),
        personal_cover: { revision: 'original', width: 200, height: 300 },
      };
      const cover = deferred<Media>();
      const rating = deferred<Media>();
      api.client.get.mockResolvedValue(covered);
      api.client.updatePersonalCover.mockReturnValue(cover.promise);
      api.client.updateTracking.mockReturnValue(rating.promise);
      await open('/catalog/one');
      rate();
      find('[aria-controls="personal-cover-actions"]').click();
      await settle();
      find('#personal-cover-actions button + button').click();
      await settle();
      expect(api.client.updatePersonalCover).toHaveBeenCalledExactlyOnceWith('first', alice, {
        kind: 'remove',
      });
      expect(api.client.updateTracking).toHaveBeenCalledTimes(1);
      const finish = {
        cover: () => cover.resolve(work('one')),
        rating: () =>
          rating.resolve({
            ...covered,
            my_tracking: { ...entry, rating_half_points: 15 },
            average_rating_hundredths: 750,
          }),
      };
      finish[first]();
      await settle();
      finish[first === 'rating' ? 'cover' : 'rating']();
      await settle();
      expect(root().querySelector('#personal-cover-actions button + button')).toBeNull();
      expect(find('header strong').textContent).toMatch(/7[.,]50/);
      expect(find('[role=slider]').getAttribute('aria-valuenow')).toBe('7.5');
    });
  }

  for (const remove of [true, false]) {
    const action = remove ? 'removal' : 'addition';
    async function failAfterWrite() {
      api.client.get
        .mockResolvedValueOnce(work('one', remove ? entry : null))
        .mockRejectedValueOnce({ code: 'busy' });
      api.client.add.mockResolvedValue({
        media: work('one'),
        outcome: 'reused',
        cover_applied: false,
      });
      await open('/catalog/one');
      stubDialogs();
      // The DOM click helper does not move focus like a keyboard activation.
      find('.work-actions button').focus();
      find('.work-actions button').click();
      if (remove) find('dialog[open] .destructive').click();
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(find('.membership-recovery button')),
      );
      expect(root().querySelectorAll('.membership-recovery [role=status]')).toHaveLength(1);
      expect(
        root().querySelector(
          '.work-actions, app-library-tracking, app-cover-editor, .membership, [role=alert]',
        ),
      ).toBeNull();
      expect(find('.work-saga-heading button').matches(':enabled')).toBe(true);
      expect(find('.membership-recovery').textContent).toContain(
        remove ? 'removed from your library' : 'added to your library',
      );
    }

    it('retries only reads across multiple failures after confirmed ' + action, async () => {
      await failAfterWrite();
      await open('/catalog/one?page=2');
      api.client.get
        .mockRejectedValueOnce({ code: 'busy' })
        .mockResolvedValueOnce(work('one', remove ? null : entry));
      const retry = find('.membership-recovery button');
      retry.click();
      retry.click();
      await settle();
      expect(api.client.get).toHaveBeenCalledTimes(3);
      await vi.waitFor(() => expect(retry.matches(':enabled')).toBe(true));
      expect(find('.membership-recovery button')).toBe(retry);
      expect(root().querySelector('.work-actions')).toBeNull();
      retry.focus();
      retry.click();
      await vi.waitFor(() => expect(document.activeElement).toBe(find('.work-actions button')));
      expect(api.client.get).toHaveBeenCalledTimes(4);
      expect(find('.work-actions button').getAttribute('aria-label')).toBe(
        remove ? 'Add to library' : 'Remove from library',
      );
      expect(!!root().querySelector('#tracking-status')).toBe(!remove);
      expect(root().querySelector('.membership-recovery')).toBeNull();
      expect(api.client.add).toHaveBeenCalledTimes(remove ? 0 : 1);
      expect(api.client.removeFromLibrary).toHaveBeenCalledTimes(remove ? 1 : 0);
    });

    it.each(['profile', 'uuid', 'route'])(
      'ignores the late ' + action + ' read after a %s change',
      async (change) => {
        await failAfterWrite();
        const pending = deferred<Media>();
        api.client.get.mockReturnValueOnce(pending.promise);
        find('.membership-recovery button').click();
        await settle();
        expect(find('.membership-recovery button').matches(':disabled')).toBe(true);
        if (change === 'profile') api.active.set(bob);
        else await open(change === 'uuid' ? '/catalog/two' : '/library/two');
        await settle();
        if (change === 'profile') pending.reject({ code: 'busy' });
        else pending.resolve(work('old', null));
        await settle();
        expect(root().querySelector('.membership-recovery, [role=alert]')).toBeNull();
        expect(find('h1').textContent).toContain(
          change === 'profile' ? 'Series one' : 'Series two',
        );
        expect(find('#tracking-status')).toBeTruthy();
        expect(api.client.add).toHaveBeenCalledTimes(remove ? 0 : 1);
        expect(api.client.removeFromLibrary).toHaveBeenCalledTimes(remove ? 1 : 0);
      },
    );
  }

  it.each(['same', 'removed', 'different'])(
    'preserves a draft only for the same entry after a lost removal reply (%s)',
    async (result) => {
      api.client.removeFromLibrary.mockRejectedValueOnce(new Error('lost'));
      await open('/library/one');
      stubDialogs();
      const draft = editEpisode();
      find('.work-actions button').click();
      find('dialog[open] .destructive').click();
      await vi.waitFor(() => expect(find('app-library-tracking').hasAttribute('inert')).toBe(true));
      expect(find('app-library-tracking').style.display).toBe('none');
      expect(root().querySelector('app-work-collections')).toBeNull();
      api.client.get.mockResolvedValueOnce(
        work(
          'one',
          result === 'same' ? entry : result === 'removed' ? null : { ...entry, entry_id: 'new' },
        ),
      );
      find('.membership-recovery button').click();
      await vi.waitFor(() => expect(root().querySelector('.membership-recovery')).toBeNull());
      if (result === 'removed') expect(root().querySelector('app-library-tracking')).toBeNull();
      else {
        expect(find('app-library-tracking').hasAttribute('inert')).toBe(false);
        if (result === 'same') expect(find('#tracking-episode')).toBe(draft);
        expect((find('#tracking-episode') as HTMLInputElement).value).toBe(
          result === 'same' ? '5' : '4',
        );
      }
      expect(api.client.updateTracking).not.toHaveBeenCalled();
      expect(api.client.removeFromLibrary).toHaveBeenCalledTimes(1);
    },
  );

  async function uncertainRemovalWithDraft() {
    api.client.removeFromLibrary.mockRejectedValueOnce(new Error('lost'));
    await open('/library/one');
    stubDialogs();
    const draft = editEpisode();
    find('.work-actions button').click();
    find('dialog[open] .destructive').click();
    await vi.waitFor(() => expect(find('app-library-tracking').hasAttribute('inert')).toBe(true));
    return draft;
  }

  it('keeps unsaved progress on stay, Escape and a subsequent navigation veto without writing', async () => {
    const draft = await uncertainRemovalWithDraft();
    api.router.config.unshift({ path: 'denied', canActivate: [() => false], children: [] });
    for (const choice of ['stay', 'escape', 'denied']) {
      const leaving = api.router.navigateByUrl(choice === 'denied' ? '/denied' : '/library');
      await vi.waitFor(() => expect(root().querySelector('dialog[open]')).toBeTruthy());
      const dialog = find('dialog[open]');
      expect(dialog.getAttribute('aria-describedby')).toBe('leave-progress-description');
      expect(find('dialog[open] [autofocus]').textContent?.trim()).toBe('Stay');
      if (choice === 'escape') {
        expect(dialog.dispatchEvent(new Event('cancel', { cancelable: true }))).toBe(false);
      } else
        find(choice === 'stay' ? 'dialog[open] [autofocus]' : 'dialog[open] .destructive').click();
      expect(await leaving).toBe(false);
      expect(api.router.url).toBe('/library/one');
      expect(root().querySelector('dialog[open]')).toBeNull();
      expect(find('#tracking-episode')).toBe(draft);
      expect(draft.value).toBe('5');
    }
    find('.membership-recovery button').click();
    await vi.waitFor(() => expect(root().querySelector('.membership-recovery')).toBeNull());
    expect(find('#tracking-episode')).toBe(draft);
    expect(draft.value).toBe('5');
    expect(api.client.updateTracking).not.toHaveBeenCalled();
    expect(api.client.removeFromLibrary).toHaveBeenCalledTimes(1);
  });

  it('can explicitly abandon progress after repeated failed reads without saving or removing again', async () => {
    await uncertainRemovalWithDraft();
    api.client.get.mockRejectedValue({ code: 'busy' });
    for (let attempt = 1; attempt <= 2; attempt++) {
      find('.membership-recovery button').click();
      await settle();
      await vi.waitFor(() => {
        expect(api.client.get).toHaveBeenCalledTimes(attempt + 1);
        expect(find('.membership-recovery button').matches(':disabled')).toBe(false);
      });
    }
    const leaving = api.router.navigateByUrl('/library');
    await vi.waitFor(() => expect(root().querySelector('dialog[open]')).toBeTruthy());
    find('dialog[open] .destructive').click();
    expect(await leaving).toBe(true);
    expect(api.router.url).toBe('/library');
    expect(api.client.removeFromLibrary).toHaveBeenCalledTimes(1);
    expect(api.client.updateTracking).not.toHaveBeenCalled();
  });

  it('dismisses the obsolete leave question on a superseding query-only navigation', async () => {
    const draft = await uncertainRemovalWithDraft();
    const leaving = api.router.navigateByUrl('/library');
    await vi.waitFor(() => expect(root().querySelector('dialog[open]')).toBeTruthy());
    await open('/library/one?genre=ACTION');
    expect(await leaving).toBe(false);
    expect(root().querySelector('dialog[open]')).toBeNull();
    expect(find('#tracking-episode')).toBe(draft);
    expect(draft.value).toBe('5');
    expect(api.client.updateTracking).not.toHaveBeenCalled();
    const next = api.router.navigateByUrl('/library');
    await vi.waitFor(() => expect(root().querySelector('dialog[open]')).toBeTruthy());
    find('dialog[open] .destructive').click();
    expect(await next).toBe(true);
    expect(api.client.updateTracking).not.toHaveBeenCalled();
    expect(api.client.removeFromLibrary).toHaveBeenCalledTimes(1);
  });

  it('cancels the leave question when an outstanding read restores the entry', async () => {
    const draft = await uncertainRemovalWithDraft();
    const pending = deferred<Media>();
    api.client.get.mockReturnValueOnce(pending.promise);
    find('.membership-recovery button').click();
    const leaving = api.router.navigateByUrl('/library');
    await vi.waitFor(() => expect(root().querySelector('dialog[open]')).toBeTruthy());
    pending.resolve(work('one'));
    expect(await leaving).toBe(false);
    await settle();
    expect(root().querySelector('dialog[open], .membership-recovery')).toBeNull();
    expect(find('#tracking-episode')).toBe(draft);
    expect(draft.value).toBe('5');
    expect(api.client.updateTracking).not.toHaveBeenCalled();
  });

  it('does not ask about another profile’s progress after a lost reply', async () => {
    await uncertainRemovalWithDraft();
    api.active.set(bob);
    await open('/library');
    expect(api.client.updateTracking).not.toHaveBeenCalled();
    expect(api.client.removeFromLibrary).toHaveBeenCalledTimes(1);
  });

  it('separates a refused membership change from a lost reply', async () => {
    api.client.get.mockResolvedValueOnce(work('one', null));
    api.client.add.mockRejectedValueOnce({ code: 'busy' }).mockRejectedValueOnce(new Error('lost'));
    await open('/catalog/one');
    find('.work-actions button').click();
    await settle();
    expect(find('[role=alert]').textContent).toContain('busy');
    expect(root().querySelector('.membership-recovery')).toBeNull();
    find('.work-actions button').click();
    await settle();
    expect(find('.membership-recovery').textContent).toContain('could not confirm');
    expect(root().querySelector('.work-actions')).toBeNull();
    find('.membership-recovery button').click();
    await settle();
    expect(api.client.add).toHaveBeenCalledTimes(2);
    expect(root().querySelector('.catalog-success')).toBeNull();
  });

  it('ignores a late membership failure after a change of profile', async () => {
    const pending = deferred<never>();
    api.client.get.mockResolvedValueOnce(work('one', null)).mockResolvedValue(work('one'));
    api.client.add.mockReturnValue(pending.promise);
    await open('/catalog/one');
    find('.work-actions button').click();
    await settle();
    expect(api.client.add).toHaveBeenCalledExactlyOnceWith('one', alice);
    expect(find('main').getAttribute('aria-busy')).toBe('true');
    api.active.set(bob);
    await settle();
    pending.reject({ code: 'stale_context' });
    await settle();
    expect(root().querySelector('[role=alert]')).toBeNull();
    expect(find('main').getAttribute('aria-busy')).toBe('false');
    expect(find('#tracking-status')).toBeTruthy();
  });

  it('does not lose an unblurred progress edit on a query-only navigation', async () => {
    await open('/library/one?genre=DRAMA');
    editEpisode();
    await open('/library/one?genre=ACTION');
    expect((find('#tracking-episode') as HTMLInputElement).value).toBe('5');
  });

  it('does not read the same new work twice when id and query change together', async () => {
    await open('/catalog/one?genre=DRAMA');
    await open('/catalog/two?genre=ACTION');
    expect(find('h1').textContent).toContain('Series two');
    const reads = api.client.get.mock.calls.map(([id]) => id);
    expect(reads).toEqual(['one', 'two']);
  });

  it('keeps the active read and refreshes the saga return link on a query-only navigation', async () => {
    const pending = deferred<Media>();
    api.client.get.mockReturnValue(pending.promise);
    await open('/catalog/one');
    await open('/catalog/one?from_saga=s');
    pending.resolve(work('one'));
    await settle();
    expect(api.client.get).toHaveBeenCalledExactlyOnceWith('one');
    expect(find('nav a').getAttribute('href')).toBe('/catalog/sagas/s?from_saga=s');
    await open('/catalog/one?genre=DRAMA');
    expect(find('nav a').getAttribute('href')).toBe('/catalog?genre=DRAMA');
  });

  function stubDialogs() {
    for (const dialog of root().querySelectorAll('dialog')) {
      dialog.showModal = () => {
        dialog.open = true;
      };
    }
  }

  it('returns to collections without reading the work when its collection disappeared', async () => {
    await harness.navigateByUrl('/collections/gone/one');
    await vi.waitFor(() => expect(api.router.url).toBe('/collections'));
    expect(api.client.get).not.toHaveBeenCalled();
  });

  it('protects the real edit route, cancels discard and returns to the same filtered detail', async () => {
    const path = '/library/one?genre=DRAMA';
    await open(path);
    find('a[href="/library/one/edit?genre=DRAMA"]').click();
    await settle();
    const title = find('form input[required]') as HTMLInputElement;
    stubDialogs();
    title.value = 'Draft';
    title.dispatchEvent(new Event('input'));
    const leave = api.router.navigateByUrl(path);
    await vi.waitFor(() => expect(root().querySelector('dialog[open]')).toBeTruthy());
    expect(find('dialog[open]').getAttribute('aria-describedby')).toBe('discard-draft-description');
    find('dialog[open] button[autofocus]').click();
    expect(await leave).toBe(false);
    expect(title.value).toBe('Draft');
    const discard = api.router.navigateByUrl(path);
    await vi.waitFor(() => expect(root().querySelector('dialog[open]')).toBeTruthy());
    find('dialog[open] .destructive').click();
    expect(await discard).toBe(true);
    await settle();
    expect(api.router.url).toBe(path);
    expect(find('h1').textContent).toContain('Series one');
  });

  it('keeps the work on removal and isolates a re-added entry from the first rating', async () => {
    const first = deferred<Media>();
    const fresh = work('one', {
      entry_id: 'fresh',
      rating_half_points: null,
      progress: null,
      status: 'TO_CONSUME',
      personal_comment: null,
    });
    api.client.get
      .mockResolvedValueOnce(work('one'))
      .mockResolvedValueOnce(work('one', null))
      .mockResolvedValueOnce(fresh);
    api.client.add.mockResolvedValue({ media: fresh, outcome: 'reused', cover_applied: false });
    api.client.updateTracking.mockReturnValueOnce(first.promise);
    await open('/library/one');
    rate();
    await settle();
    expect(api.client.updateTracking).toHaveBeenCalledTimes(1);
    stubDialogs();
    find('.work-actions button').click();
    find('dialog[open] .destructive').click();
    await settle();
    expect(api.client.removeFromLibrary).toHaveBeenCalledExactlyOnceWith('one', alice);
    await vi.waitFor(() => expect(root().querySelector('#tracking-status')).toBeNull());
    expect(api.router.url).toBe('/library/one');
    find('.work-actions button').click();
    await settle();
    expect(api.client.add).toHaveBeenCalledExactlyOnceWith('one', alice);
    await vi.waitFor(() => expect(api.client.listCollections).toHaveBeenCalledWith(alice, 'fresh'));
    first.resolve(work('one', { ...entry, rating_half_points: 15 }));
    await settle();
    expect(root().textContent).not.toContain('Private note');
    expect((find('#tracking-status') as HTMLSelectElement).value).toBe('TO_CONSUME');
    expect((find('#tracking-episode') as HTMLInputElement).value).toBe('');
    expect(api.client.delete).not.toHaveBeenCalled();
  });

  it('handles a reference created between opening deletion and confirming it', async () => {
    api.client.get.mockResolvedValue(work('one', null));
    api.client.delete.mockRejectedValue({ code: 'media_referenced' });
    await open('/catalog/one');
    stubDialogs();
    find('.work-actions button.danger').click();
    find('dialog[open] .destructive').click();
    await settle();
    expect(api.client.delete).toHaveBeenCalledExactlyOnceWith('one');
    expect(find('main > [role=alert]').textContent).toBeTruthy();
    find('[aria-describedby="delete-restriction"]').click();
    expect(document.activeElement).toBe(find('#delete-restriction'));
    expect(root().querySelector('dialog[open]')).toBeNull();
  });

  it('retires the deleted title and retries only the filtered list navigation', async () => {
    api.client.get.mockResolvedValue(work('one', null));
    await open('/catalog/one?title=Rain');
    stubDialogs();
    const navigate = vi
      .spyOn(api.router, 'navigate')
      .mockRejectedValueOnce(new Error('chunk unavailable'))
      .mockResolvedValueOnce(false);
    find('.work-actions button.danger').click();
    find('dialog[open] .destructive').click();
    await settle();
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(root().textContent).toContain(
        'The title was deleted, but the list could not be displayed.',
      );
    });
    expect(root().querySelector('.work-actions, article, dialog')).toBeNull();
    expect(document.activeElement).toBe(find('main button'));
    find('main button').click();
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(root().querySelector('main button')).toBeTruthy();
    });
    find('main button').click();
    await vi.waitFor(() => expect(api.router.url).toBe('/catalog?title=Rain'));
    expect(navigate).toHaveBeenCalledTimes(3);
    expect(api.client.delete).toHaveBeenCalledExactlyOnceWith('one');
  });

  it.each([false, true])(
    'asks for verification after a lost deletion reply regardless of mutation (%s)',
    async (applied) => {
      const genres = deferred<string[]>();
      api.client.genres.mockReturnValueOnce(genres.promise);
      let mutations = 0;
      api.client.get.mockResolvedValue(work('one', null));
      api.client.delete.mockImplementationOnce(async () => {
        if (applied) mutations++;
        throw { code: 'internal' };
      });
      await open('/catalog/one');
      stubDialogs();
      find('.work-actions button.danger').click();
      expect(find('#delete-work-description').textContent).toContain('Series one');
      find('dialog[open] .destructive').click();
      await settle();
      genres.reject({ code: 'busy' });
      await Promise.resolve();
      await settle();
      expect(find('main > [role=alert]').textContent).toContain('still in the catalog');
      expect(api.client.delete).toHaveBeenCalledExactlyOnceWith('one');
      expect(mutations).toBe(Number(applied));
      expect(api.router.url).toBe('/catalog/one');
    },
  );

  it.each([false, true])(
    'recovers lost deletion focus without overriding a shortcut (moved: %s)',
    async (moved) => {
      const pending = deferred<void>();
      api.client.get.mockResolvedValue(work('one', null));
      api.client.delete.mockReturnValueOnce(pending.promise);
      await open('/catalog/one');
      stubDialogs();
      find('.work-actions button.danger').click();
      const confirm = find('dialog[open] .destructive');
      confirm.focus();
      confirm.click();
      confirm.blur();
      const shortcut = find('.detail-shortcuts a');
      if (moved) shortcut.focus();
      pending.reject(new Error('lost reply'));
      await settle();
      expect(document.activeElement).toBe(moved ? shortcut : find('.detail-navigation .back-link'));
      expect(root().querySelectorAll('main > [role=alert]')).toHaveLength(1);
      expect(api.client.delete).toHaveBeenCalledExactlyOnceWith('one');
    },
  );

  it('keeps the current detail when deletion is not acknowledged', async () => {
    api.client.get.mockResolvedValue(work('one', null));
    api.client.delete.mockRejectedValue(new Error('lost reply'));
    await open('/catalog/one');
    stubDialogs();
    find('.work-actions button.danger').click();
    find('dialog[open] .destructive').click();
    await settle();
    expect(find('main > [role=alert]').textContent).toBeTruthy();
    expect(root().querySelector('#write-result')).toBeNull();
    expect(find('article h1').textContent).toContain('Series one');
    expect(api.router.url).toBe('/catalog/one');
  });

  it('returns to the filtered catalog after confirmed deletion', async () => {
    api.client.get.mockResolvedValue(work('one', null));
    await open('/catalog/one?title=Rain');
    stubDialogs();
    find('.work-actions button.danger').click();
    find('dialog[open] .destructive').click();
    await settle();
    expect(api.client.delete).toHaveBeenCalledExactlyOnceWith('one');
    await vi.waitFor(() => expect(api.router.url).toBe('/catalog?title=Rain'));
  });

  it('hides dormant chapter progress on a one-shot and shows it again on a series', async () => {
    const manga = work('one', { ...entry, progress: { kind: 'chapter', chapter: 8 } });
    function edition(format: 'ONE_SHOT' | 'SERIES'): Media {
      return {
        ...manga,
        input: {
          ...manga.input,
          release_state: 'COMPLETE',
          details: {
            media_type: 'MANGA',
            format,
            authors: [],
            illustrators: [],
            chapters_count: null,
            volume_count: null,
            demographic: null,
          },
        },
      };
    }
    api.client.get.mockResolvedValueOnce(edition('ONE_SHOT')).mockResolvedValue(edition('SERIES'));
    await open('/library/one');
    expect(find('#tracking-status')).toBeTruthy();
    expect(root().querySelector('input[type=number]')).toBeNull();
    await open('/catalog/one');
    expect((find('#tracking-chapter') as HTMLInputElement).value).toBe('8');
    expect(api.client.updateTracking).not.toHaveBeenCalled();
  });

  it('ignores an obsolete genre error while the new work is still loading', async () => {
    const genres = deferred<string[]>();
    const next = deferred<Media>();
    api.client.genres.mockReturnValueOnce(genres.promise);
    await open('/catalog/one');
    api.client.get.mockReturnValueOnce(next.promise);
    await open('/catalog/two');
    genres.reject({ code: 'busy' });
    await settle();
    expect(root().querySelector('[role=alert]')).toBeNull();
    expect(find('main').getAttribute('aria-busy')).toBe('true');
    const back = find('nav a');
    back.focus();
    next.resolve(work('two'));
    await settle();
    expect(document.activeElement).toBe(back);
    expect(find('h1').textContent).toContain('Series two');
  });

  it('keeps a current genre failure visible without hiding the work', async () => {
    api.client.genres.mockRejectedValueOnce({ code: 'busy' });
    await open('/catalog/one');
    expect(find('main > [role=alert]').textContent).toBeTruthy();
    expect(find('h1').textContent).toContain('Series one');
  });

  it('keeps homonyms distinct and retains the association on failed removal', async () => {
    api.client.listSagas.mockResolvedValue(
      ['first', 'second'].map((id) => ({ id, name: 'Same title', work_count: 1 })),
    );
    api.client.changeSaga.mockRejectedValueOnce({ code: 'busy' });
    await open('/catalog/one');
    const link = find('a[href="/catalog/sagas/second"]');
    expect(link.textContent).toContain('View saga');
    const remove = find('.work-saga-list li:last-child button');
    expect(remove.getAttribute('aria-label')).toContain('Same title');
    remove.click();
    await settle();
    expect(api.client.changeSaga).toHaveBeenCalledWith({
      action: 'remove',
      saga_id: 'second',
      work_id: 'one',
    });
    expect(api.router.url).toBe('/catalog/one');
    expect(find('.work-sagas [role=alert]').textContent).toBeTruthy();
    expect(root().querySelectorAll('.work-saga-list a')).toHaveLength(2);
    expect(remove.matches(':disabled')).toBe(false);
  });

  it('lets a pending saga removal finish after a refused shared deletion', async () => {
    const change = deferred<string>();
    api.client.listSagas.mockResolvedValue([{ id: 's', name: 'Shared saga', work_count: 1 }]);
    api.client.changeSaga.mockReturnValueOnce(change.promise);
    api.client.get.mockResolvedValue(work('one', null));
    api.client.delete.mockRejectedValueOnce({ code: 'busy' });
    await open('/catalog/one');
    stubDialogs();
    find('.work-saga-list button').click();
    find('.work-actions button.danger').click();
    find('dialog[open] .destructive').click();
    await settle();
    expect(find('main > [role=alert]').textContent).toContain('busy');
    api.client.listSagas.mockResolvedValue([]);
    change.resolve('s');
    await vi.waitFor(() => expect(root().querySelector('.work-saga-list')).toBeNull());
    expect(find('.work-saga-heading button').matches(':disabled')).toBe(false);
  });

  it('does not release a newer saga operation or redirect when an old action completes', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const saga = { id: 's', name: 'Shared saga', work_count: 2 };
    api.client.listSagas.mockResolvedValue([saga]);
    api.client.changeSaga.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await open('/catalog/one');
    find('.work-saga-list button').click();
    await open('/catalog/two');
    find('.work-saga-list button').click();
    await settle();
    expect(api.client.changeSaga.mock.calls).toEqual([
      [{ action: 'remove', saga_id: 's', work_id: 'one' }],
      [{ action: 'remove', saga_id: 's', work_id: 'two' }],
    ]);
    first.reject({ code: 'busy' });
    await settle();
    expect(find('.work-saga-list button').matches(':disabled')).toBe(true);
    expect(root().querySelector('.work-sagas [role=alert]')).toBeNull();
    api.client.listSagas.mockResolvedValue([]);
    second.resolve('s');
    await vi.waitFor(() => expect(root().querySelector('.work-saga-list')).toBeNull());
    expect(api.router.url).toBe('/catalog/two');
  });

  it('does not let the initial linked saga read overwrite a successful association', async () => {
    const stale = deferred<SagaSummary[]>();
    const saga = { id: 's', name: 'New saga', work_count: 1 };
    api.client.listSagas.mockImplementation(async (id) => (id ? stale.promise : [saga]));
    api.client.changeSaga.mockResolvedValue('s');
    await open('/catalog/one');
    stubDialogs();
    find('.work-saga-heading button').click();
    await settle();
    api.client.listSagas.mockResolvedValue([saga]);
    find('dialog[open] .saga-result').click();
    await vi.waitFor(() =>
      expect(root().querySelector('.work-saga-list a')?.textContent).toContain('New saga'),
    );
    stale.resolve([]);
    await settle();
    expect(find('.work-saga-list a').textContent).toContain('New saga');
    expect(root().querySelector('dialog[open]')).toBeNull();
  });

  it('ignores a completed deletion after leaving the detail component', async () => {
    const deletion = deferred<void>();
    api.client.delete.mockReturnValueOnce(deletion.promise);
    api.client.get.mockResolvedValueOnce(work('one', null));
    await open('/catalog/one');
    stubDialogs();
    find('.work-actions button.danger').click();
    find('dialog[open] .destructive').click();
    expect(api.client.delete).toHaveBeenCalledExactlyOnceWith('one');
    await open('/library/two');
    deletion.resolve();
    await settle();
    expect(api.router.url).toBe('/library/two');
    expect(find('h1').textContent).toContain('Series two');
  });

  it('does not finish a newer load when an older read fails', async () => {
    const first = deferred<Media>();
    const second = deferred<Media>();
    api.client.get.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await open('/library/one');
    await open('/library/two');
    first.reject({ code: 'missing_media' });
    await settle();
    expect(find('main').getAttribute('aria-busy')).toBe('true');
    expect(root().querySelector('[role=alert]')).toBeNull();
    expect(root().querySelector('article')).toBeNull();
    second.resolve(work('two'));
    await settle();
    expect(find('h1').textContent).toContain('Series two');
  });

  it('discards a late progress write on a new generation of the same profile and entry', async () => {
    const pending = deferred<Media>();
    api.client.updateTracking.mockReturnValueOnce(pending.promise);
    await open('/library/one');
    editEpisode().dispatchEvent(new Event('blur'));
    await settle();
    expect(api.client.updateTracking).toHaveBeenCalledTimes(1);
    api.client.get.mockResolvedValue(
      work('one', { ...entry, progress: { kind: 'episode', season: 2, episode: 9 } }),
    );
    api.active.set({ ...alice, generation: '3' });
    await settle();
    pending.resolve(
      work('one', { ...entry, progress: { kind: 'episode', season: 2, episode: 5 } }),
    );
    await settle();
    expect((find('#tracking-episode') as HTMLInputElement).value).toBe('9');
    expect(api.client.updateTracking).toHaveBeenCalledTimes(1);
  });

  it('does not carry a pending progress write across removal and re-add', async () => {
    const pending = deferred<Media>();
    const fresh = work('one', { ...entry, entry_id: 'new', progress: null });
    api.client.get
      .mockResolvedValueOnce(work('one'))
      .mockResolvedValueOnce(work('one', null))
      .mockResolvedValueOnce(fresh);
    api.client.add.mockResolvedValue({ media: fresh, outcome: 'reused', cover_applied: false });
    api.client.updateTracking.mockReturnValueOnce(pending.promise);
    await open('/library/one');
    editEpisode().dispatchEvent(new Event('blur'));
    await settle();
    stubDialogs();
    find('.work-actions button').click();
    find('dialog[open] .destructive').click();
    await vi.waitFor(() => expect(root().querySelector('#tracking-status')).toBeNull());
    find('.work-actions button').click();
    await vi.waitFor(() => expect(api.client.listCollections).toHaveBeenCalledWith(alice, 'new'));
    pending.resolve(
      work('one', { ...entry, progress: { kind: 'episode', season: 2, episode: 5 } }),
    );
    await settle();
    expect((find('#tracking-episode') as HTMLInputElement).value).toBe('');
    expect(api.client.updateTracking).toHaveBeenCalledExactlyOnceWith('first', alice, {
      kind: 'progress',
      progress: { kind: 'episode', season: 2, episode: 5 },
    });
  });

  it.each(['saga', 'collection'])(
    'retries only the read after a confirmed %s association',
    async (kind) => {
      await open('/library/one');
      stubDialogs();
      const saga = kind === 'saga';
      const panel = saga ? '.work-sagas' : 'app-work-collections';
      const openButton = find(saga ? '.work-saga-heading button' : '.collection-heading button');
      openButton.click();
      await settle();
      const input = find('dialog[open] input') as HTMLInputElement;
      input.value = 'New group';
      input.dispatchEvent(new Event('input'));
      await settle();
      api.client.changeSaga.mockResolvedValue('s');
      api.client.changeCollection.mockResolvedValue(undefined);
      const read = saga ? api.client.listSagas : api.client.listCollections;
      read.mockRejectedValueOnce({ code: 'busy' });
      find('dialog[open] .primary').click();
      await vi.waitFor(() => expect(root().querySelector(panel + ' [role=status]')).toBeTruthy());
      expect(root().querySelector('dialog[open]')).toBeNull();
      expect(openButton.matches(':disabled')).toBe(true);
      const retry = find(panel + ' [role=status] + button');
      await vi.waitFor(() => expect(document.activeElement).toBe(retry));
      retry.click();
      await vi.waitFor(() => expect(openButton.matches(':disabled')).toBe(false));
      expect(document.activeElement).toBe(openButton);
      expect(saga ? api.client.changeSaga : api.client.changeCollection).toHaveBeenCalledTimes(1);
    },
  );

  it('ignores a late saga failure without hiding an error on the current work', async () => {
    const old = deferred<SagaSummary[]>();
    api.client.listSagas.mockImplementation(async (id) => {
      if (id === 'one') return old.promise;
      if (id === 'three') throw { code: 'busy' };
      return [];
    });
    await open('/catalog/one');
    await open('/catalog/two');
    old.reject({ code: 'busy' });
    await settle();
    expect(root().querySelector('.work-sagas [role=alert]')).toBeNull();
    await open('/catalog/three');
    expect(find('h1').textContent).toContain('Series three');
    expect(find('.work-sagas [role=alert]').textContent).toBeTruthy();
  });

  it('does not carry a saga read error into another successful detail', async () => {
    api.client.listSagas.mockImplementation(async (id) => {
      if (id === 'one') throw { code: 'busy' };
      return id ? [{ id: 's', name: 'New saga', work_count: 1 }] : [];
    });
    await open('/catalog/one');
    const previous = find('.work-sagas [role=alert]').textContent;
    expect(previous).toBeTruthy();
    await open('/catalog/two');
    expect(find('a[href="/catalog/sagas/s"]').textContent).toContain('New saga');
    const alert = root().querySelector('.work-sagas [role=alert]');
    expect(alert).toBeNull();
  });

  for (const list of ['/catalog', '/library', '/collections/club']) {
    it(
      'keeps the edit cancel destination and returns to the saved detail from ' + list,
      async () => {
        const path = list + '/one';
        const query = '?genre=DRAMA';
        await open(path + '/edit' + query);
        expect(find('a.back-link').getAttribute('href')).toBe(
          (list === '/catalog' ? list : path) + query,
        );
        const description = find('form textarea') as HTMLTextAreaElement;
        description.value = 'Updated description';
        description.dispatchEvent(new Event('input'));
        const saved = work('one');
        saved.input.description = description.value;
        api.client.update.mockResolvedValue(saved);
        api.client.get.mockResolvedValue(saved);
        find('form button[type=submit]').click();
        await vi.waitFor(() => expect(api.router.url).toBe(path + query));
        await settle();
        expect(api.client.update).toHaveBeenCalledExactlyOnceWith(
          'one',
          expect.objectContaining({ description: 'Updated description' }),
        );
        expect(find('article').textContent).toContain('Updated description');
      },
    );

    it(
      'keeps return, edit and enrichment destinations and flushes progress from ' + list,
      async () => {
        const query = '?title=Rain&genre=DRAMA&page=2&size=10';
        await open(list + '/one' + query);
        const links = Array.from(root().querySelectorAll('nav a'), (a) => a.getAttribute('href'));
        expect(links).toEqual(
          expect.arrayContaining([
            list + query,
            list + '/one/edit' + query,
            list + '/one/enrich' + query,
            (list === '/catalog' ? '/catalog' : '/library') + '/new' + query,
          ]),
        );
        const pending = deferred<Media>();
        api.client.updateTracking.mockReturnValue(pending.promise);
        editEpisode();
        const navigation = api.router.navigateByUrl('/catalog/two');
        const progress = { kind: 'episode', season: 2, episode: 5 } as const;
        await vi.waitFor(() =>
          expect(api.client.updateTracking).toHaveBeenCalledExactlyOnceWith('first', alice, {
            kind: 'progress',
            progress,
          }),
        );
        expect(api.router.url).toBe(list + '/one' + query);
        pending.resolve(work('one', { ...entry, progress }));
        expect(await navigation).toBe(true);
        await settle();
        expect(find('h1').textContent).toContain('Series two');
        expect(api.client.updateTracking).toHaveBeenCalledTimes(1);
      },
    );
  }

  it('keeps the draft and cancels navigation on failure, then retries once', async () => {
    await open('/library/one');
    const input = editEpisode();
    api.client.updateTracking
      .mockRejectedValueOnce({ code: 'busy' })
      .mockResolvedValueOnce(
        work('one', { ...entry, progress: { kind: 'episode', season: 2, episode: 5 } }),
      );
    expect(await api.router.navigateByUrl('/catalog/two')).toBe(false);
    await settle();
    expect(api.router.url).toBe('/library/one');
    expect(input.value).toBe('5');
    find('fieldset [role=alert] + button').click();
    await settle();
    expect(root().querySelector('fieldset [role=alert]')).toBeNull();
    await open('/catalog/two');
    expect(api.client.updateTracking).toHaveBeenCalledTimes(2);
    expect(api.client.updateTracking.mock.calls[1]).toEqual(
      api.client.updateTracking.mock.calls[0],
    );
  });

  it('ignores a superseded work read even after the next detail is ready', async () => {
    const first = deferred<Media>();
    api.client.get.mockReturnValueOnce(first.promise).mockResolvedValueOnce(work('two', null));
    await open('/catalog/one');
    expect(find('main').getAttribute('aria-busy')).toBe('true');
    await open('/catalog/two');
    first.resolve(work('one'));
    await settle();
    expect(find('h1').textContent).toContain('Series two');
    expect(root().textContent).not.toContain('Private note');
    expect(api.sources).not.toHaveBeenCalledWith('one');
    expect(find('main').getAttribute('aria-busy')).toBe('false');
  });

  it('discards late saga data and source errors on a reused route', async () => {
    const old = deferred<SagaSummary[]>();
    const sources = deferred<never>();
    api.sources.mockReturnValueOnce(sources.promise);
    api.client.listSagas.mockImplementation(async (id) =>
      id === 'one'
        ? old.promise
        : id === 'two'
          ? [{ id: 'b', name: 'Current saga', work_count: 1 }]
          : [],
    );
    await open('/catalog/one');
    expect(api.sources).toHaveBeenCalledWith('one');
    expect(api.client.listSagas).toHaveBeenCalledWith('one');
    await open('/catalog/two');
    old.resolve([{ id: 'a', name: 'Old saga', work_count: 1 }]);
    sources.reject({ code: 'busy' });
    await settle();
    expect(find('a[href="/catalog/sagas/b"]').textContent).toContain('Current saga');
    expect(root().textContent).not.toContain('Old saga');
    expect(root().querySelector('[role=alert]')).toBeNull();
  });

  it('keeps a readable work on source failure and clears it on a missing work', async () => {
    api.sources.mockRejectedValueOnce({ code: 'busy' });
    await open('/catalog/one?from_saga=s');
    expect(find('a[href="/catalog/sagas/s?from_saga=s"]')).toBeTruthy();
    expect(find('details [role=alert]').textContent).toBeTruthy();
    expect(find('h1').textContent).toContain('Series one');
    api.client.get.mockRejectedValue({ code: 'missing_media' });
    await open('/catalog/two');
    expect(find('main > [role=alert]').textContent).toBeTruthy();
    expect(root().querySelector('article')).toBeNull();
    expect(find('main').getAttribute('aria-busy')).toBe('false');
  });

  it('replaces an outstanding read when only the profile generation changes', async () => {
    const first = deferred<Media>();
    api.client.get.mockReturnValueOnce(first.promise).mockResolvedValueOnce(work('one', null));
    await open('/library/one');
    api.active.set({ ...alice, generation: '3' });
    await settle();
    expect(find('h1').textContent).toContain('Series one');
    first.resolve(work('one'));
    await settle();
    expect(root().querySelector('#tracking-status')).toBeNull();
    expect(root().textContent).not.toContain('Private note');
  });

  it('isolates a new profile from the old rating, queued status and collections', async () => {
    const pending = deferred<Media>();
    const collections = deferred<Awaited<ReturnType<CatalogClient['listCollections']>>>();
    api.client.listCollections.mockReturnValueOnce(collections.promise).mockResolvedValue([]);
    api.client.updateTracking.mockReturnValueOnce(pending.promise);
    await open('/library/one');
    expect(api.client.listCollections).toHaveBeenCalledWith(alice, 'first');
    rate();
    const status = find('#tracking-status') as HTMLSelectElement;
    status.value = 'FINISHED';
    status.dispatchEvent(new Event('change'));
    await settle();
    expect(api.client.updateTracking).toHaveBeenCalledExactlyOnceWith('first', alice, {
      kind: 'rating',
      rating_half_points: 15,
    });
    api.client.get.mockResolvedValue(
      work('one', {
        ...entry,
        entry_id: 'second',
        rating_half_points: 6,
        personal_comment: 'Other note',
      }),
    );
    api.active.set(bob);
    await settle();
    expect(api.client.listCollections).toHaveBeenCalledWith(bob, 'second');
    pending.resolve(work('one', { ...entry, rating_half_points: 15 }));
    collections.resolve([{ id: 'old', name: 'Private club', contains_entry: true, work_count: 1 }]);
    await settle();
    expect(find('[role=slider]').getAttribute('aria-valuenow')).toBe('3');
    expect(root().textContent).toContain('Other note');
    expect(root().textContent).not.toMatch(/Private note|Private club/);
    expect(api.client.updateTracking).toHaveBeenCalledTimes(1);
  });

  it('serializes a rating and status and merges only personal tracking and the mean', async () => {
    const pending = deferred<Media>();
    const rated = work('one', { ...entry, rating_half_points: 15 });
    const second = deferred<Media>();
    api.client.updateTracking
      .mockReturnValueOnce(pending.promise)
      .mockReturnValueOnce(second.promise);
    await open('/catalog/one');
    rate();
    const status = find('#tracking-status') as HTMLSelectElement;
    status.value = 'FINISHED';
    status.dispatchEvent(new Event('change'));
    await settle();
    expect(api.client.updateTracking).toHaveBeenCalledTimes(1);
    pending.resolve({ ...rated, input: { ...rated.input, title: 'Stale title' } });
    await vi.waitFor(() => expect(api.client.updateTracking).toHaveBeenCalledTimes(2));
    await settle();
    expect(find('h1').textContent).toContain('Series one');
    expect(find('header strong').textContent).toMatch(/7[.,]50/);
    expect(api.client.updateTracking.mock.calls).toEqual([
      ['first', alice, { kind: 'rating', rating_half_points: 15 }],
      ['first', alice, { kind: 'status', status: 'FINISHED' }],
    ]);
    second.resolve(work('one', { ...entry, rating_half_points: 15, status: 'FINISHED' }));
    await settle();
    expect(status.value).toBe('FINISHED');
    expect(find('[role=slider]').getAttribute('aria-valuenow')).toBe('7.5');
  });
});
