import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  NavigationStart,
  provideRouter,
  Router,
} from '@angular/router';
import { BehaviorSubject, Subject } from 'rxjs';
import { WorkPicker } from './work-picker';
import { CollectionEditor } from './collection-editor';
import { Sagas } from './sagas';
import { WorkDetail } from './work-detail';
import { Catalog } from './catalog';
import type {
  CatalogQuery,
  ExternalConfirmationResult,
  ExternalOfferedDetails,
  ExternalPreview,
  ExternalSearchCandidate,
  ExternalSearchResult,
  LibraryAddResult,
  Media,
  ProfileContext,
} from '../native/generated/contracts';
import { NativeClient } from '../native/native-client';
import { CatalogClient } from './catalog-client';
import { CoverClient } from './cover-client';

describe('catalog', () => {
  const profile: ProfileContext = { profile_id: 'profile-id', generation: '1' };
  const activeContext = signal<ProfileContext | null>(null);
  const work: Media = {
    id: 'book-id',
    average_rating_hundredths: null,
    my_tracking: null,
    shared_cover: null,
    personal_cover: null,
    created_at: '2026-12-01T10:00:00Z',
    in_my_library: false,
    referenced_by_library: false,
    input: {
      title: 'Book',
      original_title: null,
      description: null,
      release_date: null,
      end_date: null,
      release_state: 'COMPLETE',
      genres: [],
      details: { media_type: 'BOOK', authors: [], edition: null, page_count: null },
    },
  };
  const addedWork: LibraryAddResult = {
    media: { ...work, in_my_library: true, referenced_by_library: true },
    outcome: 'reused',
    cover_applied: false,
  };
  const url = new BehaviorSubject([]);
  const queryParamMap = new BehaviorSubject(convertToParamMap({}));
  const route = {
    url,
    paramMap: new BehaviorSubject(convertToParamMap({})),
    queryParamMap,
    snapshot: {
      data: { origin: 'catalog' },
      routeConfig: { path: 'catalog' },
      queryParamMap: convertToParamMap({}),
      paramMap: convertToParamMap({}),
    },
  };
  const client = {
    listCollections: vi.fn().mockResolvedValue([]),
    changeSaga: vi.fn(),
    readSaga: vi.fn(),
    listLibrary: vi.fn(),
    changeCollection: vi.fn(),
    listSagas: vi.fn().mockResolvedValue([]),
    genres: vi.fn(),
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    reviewIdentity: vi.fn(),
    confirmIdentity: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    add: vi.fn(),
    createAndAdd: vi.fn(),
  };
  const native = {
    discoveryPreferencesRevision: signal(0),
    listProviderCapabilities: () =>
      Promise.resolve([
        {
          media_type: 'BOOK',
          default_provider: 'open_library',
          available_providers: ['open_library'],
        },
        { media_type: 'SERIES', default_provider: 'tvmaze', available_providers: ['tvmaze'] },
        ...['FILM', 'ANIME', 'MANGA', 'COMICS'].map((media_type) => ({
          media_type,
          default_provider: 'wikidata',
          available_providers: ['wikidata'],
        })),
      ]),
    activeContext,
    activeProfile: () => ({ id: 'profile-id', name: 'Alice', created_at: '' }),
    searchExternal: vi.fn(),
    previewExternal: vi.fn(),
    confirmExternal: vi.fn(),
    rebindExternalPreview: vi.fn(),
    listExternalSources: vi.fn(),
    openExternalLink: vi.fn(),
  };
  const cover = {
    prepare: vi.fn(),
    prepareExternal: vi.fn(),
    preview: vi.fn(),
    discard: vi.fn(),
    cancelThumbnails: vi.fn(),
    cachedThumbnail: vi.fn(),
  };
  const reference = { provider: 'open_library', namespace: 'work', external_id: 'OL1W' } as const;
  const candidate: ExternalSearchCandidate = {
    reference,
    title: 'Book',
    authors: ['Book Author'],
    first_publish_year: 1965,
    suggested_edition: { external_id: 'OL2M', title: 'Paperback', language: 'eng' },
  };
  const bookDetails = {
    media_type: 'BOOK',
    authors: ['Book Author'],
    edition: null,
    page_count: null,
  } satisfies ExternalOfferedDetails;
  const localTarget = {
    id: work.id,
    title: work.input.title,
    in_my_library: false,
    release_date: { precision: 'day', year: 1965, month: 8, day: 1 },
    details: { ...bookDetails },
    shared_cover: null,
  } satisfies NonNullable<ExternalPreview['resolution']['target']>;
  const externalPreview: ExternalPreview = {
    reference,
    edition_id: null,
    revision: 'original',
    preview_token: 'original-token',
    offered: {
      title: 'Book',
      original_title: null,
      release_date: null,
      end_date: null,
      release_state: null,
      genres: [],
      details: bookDetails,
    },
    first_publish_year: 1965,
    sources: [
      {
        reference,
        canonical_url: 'https://openlibrary.org/works/OL1W',
        verified_at: null,
        attributions: [
          {
            field: 'title',
            source_url: 'https://openlibrary.org/works/OL1W',
            rights_policy: 'LicenseRef-OpenLibrary-Factual-Metadata',
            credit: 'Open Library',
            modified: false,
          },
        ],
      },
    ],
    resolution: { candidates: [], target: null, new_references: [reference] },
  };
  const showReference = { provider: 'tvmaze', namespace: 'show', external_id: '169' } as const;
  const seriesCandidate: ExternalSearchCandidate = {
    reference: showReference,
    title: 'Breaking Bad',
    authors: [],
    first_publish_year: 2008,
    suggested_edition: null,
  };
  const canonicalUrl = 'https://www.tvmaze.com/shows/169/breaking-bad';
  const seriesPreview: ExternalPreview = {
    reference: showReference,
    edition_id: null,
    revision: 'series-original',
    preview_token: 'series-token',
    first_publish_year: 2008,
    offered: {
      title: seriesCandidate.title,
      original_title: null,
      release_date: { precision: 'day', year: 2008, month: 1, day: 20 },
      end_date: { precision: 'day', year: 2013, month: 9, day: 29 },
      release_state: 'COMPLETE',
      genres: ['DRAMA'],
      details: { media_type: 'SERIES', episodes_count: 62, seasons_count: 5 },
    },
    sources: [
      {
        reference: showReference,
        canonical_url: canonicalUrl,
        verified_at: null,
        attributions: [
          {
            field: 'episodes_count',
            source_url: canonicalUrl,
            rights_policy: 'CC-BY-SA-4.0',
            credit: 'TVmaze',
            modified: false,
          },
        ],
      },
    ],
    resolution: { candidates: [], target: null, new_references: [showReference] },
  };

  function button(root: HTMLElement, label: string): HTMLButtonElement {
    return [...root.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)!;
  }

  function enter(
    control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
    value: string,
  ): void {
    control.value = value;
    control.dispatchEvent(new Event(control instanceof HTMLSelectElement ? 'change' : 'input'));
  }

  function openManual(root: HTMLElement): void {
    root.querySelector<HTMLButtonElement>('.manual')!.click();
  }
  beforeEach(() => {
    vi.resetAllMocks();
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.open = false;
    });
    client.genres.mockResolvedValue(['ACTION']);
    client.listSagas.mockResolvedValue([]);
    client.list.mockResolvedValue({ items: [], total: 0 });
    native.searchExternal.mockResolvedValue({ candidates: [candidate], partial: false });
    native.previewExternal.mockResolvedValue(externalPreview);
    cover.prepareExternal.mockResolvedValue(null);
    native.listExternalSources.mockResolvedValue([]);
    activeContext.set(null);
    route.paramMap.next(convertToParamMap({}));
    route.snapshot.routeConfig.path = 'catalog';
    route.snapshot.queryParamMap = convertToParamMap({});
    route.snapshot.paramMap = convertToParamMap({});
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: route },
        { provide: CatalogClient, useValue: client },
        { provide: NativeClient, useValue: native },
        { provide: CoverClient, useValue: cover },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });
  const personalWork: Media = {
    ...work,
    in_my_library: true,
    my_tracking: {
      entry_id: 'personal-id',
      status: 'TO_CONSUME',
      progress: null,
      rating_half_points: null,
      personal_comment: null,
    },
  };

  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((ok, fail) => {
      resolve = ok;
      reject = fail;
    });
    return { promise, resolve, reject };
  }

  it.each(['destroy', 'route', 'profile', 'refresh'])(
    'does not replay or revive a stale Saga append after %s',
    async (mode) => {
      const params = route.paramMap;
      params.next(convertToParamMap({ id: 's' }));
      const write = deferred<string>();
      const detail = { saga: { name: 'First', id: 's', work_count: 1 }, works: [work] };
      client.readSaga.mockResolvedValue(detail);
      client.changeSaga.mockReturnValue(write.promise);
      const fixture = TestBed.createComponent(Sagas);
      fixture.detectChanges();
      await fixture.whenStable();
      const owner = fixture.componentInstance;
      await vi.waitFor(() => expect(owner['detail']()?.saga.id).toBe('s'));
      await owner['findWorks']('Book', 0, 12);
      expect(client.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ exclude_saga_id: 's' }),
      );
      const pending = owner['appendWorks']([work.id]);
      expect(await owner['appendWorks'](['other'])).toBe(false);
      expect(client.changeSaga).toHaveBeenCalledExactlyOnceWith({
        action: 'append',
        saga_id: 's',
        work_ids: ['book-id'],
      });
      if (mode === 'destroy') fixture.destroy();
      if (mode === 'profile') {
        activeContext.set(profile);
        fixture.detectChanges();
        await fixture.whenStable();
      }
      if (mode === 'route') {
        client.readSaga.mockResolvedValue({ saga: { ...detail.saga, id: 'b' }, works: [] });
        params.next(convertToParamMap({ id: 'b' }));
        fixture.detectChanges();
        await fixture.whenStable();
      }
      if (mode === 'refresh') client.readSaga.mockRejectedValueOnce(new Error('offline'));
      write.resolve('s');
      await pending;
      expect(client.changeSaga).toHaveBeenCalledTimes(1);
      expect(client.readSaga).toHaveBeenCalledTimes(mode === 'destroy' ? 1 : 2);
      if (mode === 'route') expect(owner['detail']()?.saga.id).toBe('b');
      if (mode === 'refresh') {
        expect(owner['failed']()).toBe(true);
        expect(owner['detail']()).toBeNull();
        owner['beginEdit']();
        expect(owner['editor']()).toBeNull();
        client.readSaga.mockRejectedValueOnce(new Error('still offline'));
        await owner['load']('s', true);
        expect(owner['needsRefresh']()).toBe(true);
        expect(await owner['appendWorks'](['other'])).toBe(false);
        const saved = { ...work, id: 'saved' };
        client.readSaga.mockResolvedValueOnce({ ...detail, works: [saved, work] });
        await owner['load']('s', true);
        owner['beginEdit']();
        expect(owner['works']().map(({ id }) => id)).toEqual(['saved', 'book-id']);
        expect(owner['needsRefresh']()).toBe(false);
        expect(client.changeSaga).toHaveBeenCalledTimes(1);
      }
    },
  );

  it.each(['profile', 'destroy', 'refusal', 'refresh', 'success'])(
    'scopes Collection entry IDs through %s',
    async (mode) => {
      activeContext.set(profile);
      route.snapshot.routeConfig.path = 'collections/:collectionId';
      route.snapshot.paramMap = convertToParamMap({ collectionId: 'c' });
      client.listCollections.mockResolvedValue([{ id: 'c', name: 'Collection', work_count: 0 }]);
      client.listLibrary.mockResolvedValue({ items: [], total: 0 });
      const fixture = TestBed.createComponent(Catalog);
      fixture.detectChanges();
      await fixture.whenStable();
      const owner = fixture.componentInstance;
      const item = personalWork;
      client.listLibrary.mockResolvedValueOnce({ items: [item], total: 1 });
      const result = await owner['findCollectionWorks']('Book', 1, 12);
      expect(client.listLibrary).toHaveBeenLastCalledWith(
        expect.objectContaining({ exclude_collection_id: 'c', page: 1, title: 'Book' }),
        profile,
      );
      const write = deferred<void>();
      client.changeCollection.mockReturnValue(write.promise);
      const pending = owner['appendCollectionWorks'](result.items.map(owner['workEntry']));
      expect(await owner['appendCollectionWorks'](['other'])).toBe(false);
      expect(client.changeCollection).toHaveBeenCalledExactlyOnceWith(profile, {
        action: 'add',
        collection_id: 'c',
        entry_ids: ['personal-id'],
      });
      if (mode === 'profile') activeContext.set({ ...profile, generation: '2' });
      if (mode === 'destroy') fixture.destroy();
      if (mode === 'refresh') client.listCollections.mockRejectedValueOnce(new Error('offline'));
      if (mode === 'refusal') write.reject({ code: 'busy' });
      else write.resolve();
      const applied = await pending;
      expect(client.changeCollection).toHaveBeenCalledTimes(1);
      if (mode === 'destroy' || mode === 'profile')
        expect(client.listCollections.mock.calls.filter(([ctx]) => ctx === profile)).toHaveLength(
          1,
        );
      else expect(applied).toBe(mode !== 'refusal');
      if (mode === 'refusal') expect(owner['error']()).toBe('');
      if (mode === 'refresh') {
        expect(owner['collectionRefresh']()).toBe(true);
        expect(await owner['appendCollectionWorks'](['personal-id'])).toBe(false);
        owner['retryCollection']();
        await vi.waitFor(() => expect(owner['collectionRefresh']()).toBe(false));
        expect(client.changeCollection).toHaveBeenCalledTimes(1);
      }
    },
  );

  it.each(['cancel', 'reject', 'success', 'profile', 'route', 'refused'])(
    'separates confirmed collection deletion from navigation through %s',
    async (mode) => {
      activeContext.set(profile);
      route.snapshot.routeConfig.path = 'collections/:collectionId';
      route.snapshot.paramMap = convertToParamMap({ collectionId: 'c' });
      client.listCollections.mockResolvedValue([{ id: 'c', name: 'Collection', work_count: 1 }]);
      client.listLibrary.mockResolvedValue({ items: [personalWork], total: 1 });
      const fixture = TestBed.createComponent(Catalog);
      vi.spyOn(fixture.nativeElement, 'getBoundingClientRect').mockReturnValue({
        width: 0,
      } as DOMRect);
      fixture.detectChanges();
      await fixture.whenStable();
      const root: HTMLElement = fixture.nativeElement;
      fixture.detectChanges();
      await vi.waitFor(() => expect(root.querySelector('[data-work-id]')).toBeTruthy());
      const navigate = vi.mocked(TestBed.inject(Router).navigate);
      const pending = deferred<boolean>();
      if (mode === 'cancel') navigate.mockResolvedValueOnce(false);
      if (mode === 'reject') navigate.mockRejectedValueOnce(new Error('blocked'));
      if (mode === 'success') navigate.mockResolvedValueOnce(true);
      if (mode === 'route' || mode === 'profile') navigate.mockReturnValueOnce(pending.promise);
      client.changeCollection.mockImplementation(async () => {
        if (mode === 'refused') throw { code: 'busy' };
        client.listCollections.mockResolvedValue([]);
      });
      await vi.waitFor(() =>
        expect(
          root.querySelector<HTMLButtonElement>('.secondary.collection-control')?.disabled,
        ).toBe(false),
      );
      root.querySelector<HTMLButtonElement>('.secondary.collection-control')!.click();
      fixture.detectChanges();
      await vi.waitFor(() => expect(root.querySelector('.delete-collection')).toBeTruthy());
      root.querySelector<HTMLButtonElement>('.delete-collection')!.click();
      fixture.detectChanges();
      root.querySelector<HTMLButtonElement>('dialog[open] .destructive')!.click();
      const owner = fixture.componentInstance;
      if (mode === 'refused') {
        await vi.waitFor(() =>
          expect(root.querySelector('dialog[open] [role=alert]')).toBeTruthy(),
        );
        expect(root.querySelector('[data-work-id]')).toBeTruthy();
        expect(navigate).not.toHaveBeenCalled();
        return;
      }
      await vi.waitFor(() => expect(root.querySelector('main > button')).toBeTruthy());
      const recovery = root.querySelector<HTMLButtonElement>('main > button')!;
      expect(root.querySelector('[data-work-id]')).toBeNull();
      expect(root.querySelector('.collection-control')).toBeNull();
      expect(root.querySelector('dialog[open]')).toBeNull();
      expect(root.querySelector('main > [role=status]')?.textContent).toContain(
        'The collection was deleted.',
      );
      expect(document.activeElement).toBe(recovery);
      expect(await owner['changeCollection']({ action: 'delete', collection_id: 'c' })).toBe(false);
      if (mode === 'profile' || mode === 'route') {
        client.listCollections.mockResolvedValue([
          { id: mode === 'route' ? 'other' : 'c', name: 'Other collection', work_count: 1 },
        ]);
        if (mode === 'profile') activeContext.set({ ...profile, generation: '2' });
        else {
          route.snapshot.paramMap = convertToParamMap({ collectionId: 'other' });
          queryParamMap.next(convertToParamMap({ page: '0' }));
        }
        await vi.waitFor(() =>
          expect(root.querySelector('h1')?.textContent).toContain('Other collection'),
        );
        root.querySelector('h1')!.focus();
        pending.reject(new Error('late'));
        await fixture.whenStable();
        expect(document.activeElement).toBe(root.querySelector('h1'));
        expect(navigate).toHaveBeenCalledTimes(1);
      } else {
        await fixture.whenStable();
        await owner['loadRoute']();
        owner['resizePage']();
        expect(client.listCollections).toHaveBeenCalledTimes(1);
        expect(client.listLibrary).toHaveBeenCalledTimes(1);
        if (mode !== 'success') {
          navigate
            .mockRejectedValueOnce(new Error('blocked again'))
            .mockResolvedValueOnce(false)
            .mockResolvedValueOnce(true);
          for (let i = 0; i < 3; i++) {
            recovery.click();
            await vi.waitFor(() => expect(owner['returningFromDeletion']).toBeNull());
          }
          expect(navigate).toHaveBeenCalledTimes(4);
          expect(navigate).toHaveBeenLastCalledWith(['/collections']);
        } else expect(navigate).toHaveBeenCalledTimes(1);
      }
      expect(client.changeCollection).toHaveBeenCalledExactlyOnceWith(profile, {
        action: 'delete',
        collection_id: 'c',
      });
    },
  );

  it('does not repopulate deleted collection rows from a late library read', async () => {
    activeContext.set(profile);
    route.snapshot.routeConfig.path = 'collections/:collectionId';
    route.snapshot.paramMap = convertToParamMap({ collectionId: 'c' });
    client.listCollections.mockResolvedValue([{ id: 'c', name: 'Collection', work_count: 1 }]);
    client.listLibrary.mockResolvedValue({ items: [personalWork], total: 1 });
    const fixture = TestBed.createComponent(Catalog);
    vi.spyOn(fixture.nativeElement, 'getBoundingClientRect').mockReturnValue({
      width: 0,
    } as DOMRect);
    fixture.detectChanges();
    await vi.waitFor(() =>
      expect(fixture.nativeElement.querySelector('[data-work-id]')).toBeTruthy(),
    );
    vi.mocked(TestBed.inject(Router).navigate).mockResolvedValue(false);
    const owner = fixture.componentInstance;
    const write = deferred<void>();
    const read = deferred<{ items: Media[]; total: number }>();
    client.changeCollection.mockReturnValue(write.promise);
    client.listLibrary.mockReturnValueOnce(read.promise);
    const deletion = owner['changeCollection']({ action: 'delete', collection_id: 'c' });
    const stale = owner['loadRoute']();
    await vi.waitFor(() => expect(client.listLibrary).toHaveBeenCalledTimes(2));
    write.resolve();
    expect(await deletion).toBe(true);
    read.resolve({ items: [personalWork], total: 1 });
    await stale;
    await fixture.whenStable();
    expect(owner['results']()).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-work-id]')).toBeNull();
    expect(client.changeCollection).toHaveBeenCalledTimes(1);
  });

  it('defers resize through a confirmed collection write and repeated failures, then reflows once', async () => {
    activeContext.set(profile);
    route.snapshot.routeConfig.path = 'collections/:collectionId';
    route.snapshot.paramMap = convertToParamMap({ collectionId: 'c' });
    route.snapshot.queryParamMap = convertToParamMap({ page: '2', size: '10' });
    client.listCollections.mockResolvedValue([{ id: 'c', name: 'Collection', work_count: 40 }]);
    client.listLibrary.mockResolvedValue({ items: [], total: 40 });
    const write = deferred<void>();
    client.changeCollection.mockReturnValue(write.promise);
    const fixture = TestBed.createComponent(Catalog);
    vi.spyOn(fixture.nativeElement, 'getBoundingClientRect').mockReturnValue({
      width: 1200,
    } as DOMRect);
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1440);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(1100);
    fixture.detectChanges();
    await fixture.whenStable();
    const owner = fixture.componentInstance;
    const navigate = TestBed.inject(Router).navigate;
    vi.useFakeTimers();
    try {
      const resize = async () => {
        window.dispatchEvent(new Event('resize'));
        await vi.runOnlyPendingTimersAsync();
        expect(navigate).not.toHaveBeenCalled();
        expect(owner['query']).toMatchObject({ page: 2, size: 10 });
      };
      const pending = owner['appendCollectionWorks'](['personal-id']);
      await resize();
      client.listLibrary
        .mockRejectedValueOnce(new Error('offline'))
        .mockRejectedValueOnce(new Error('still offline'));
      write.resolve();
      expect(await pending).toBe(true);
      await resize();
      owner['retryCollection']();
      await resize();
      expect(owner['collectionRefresh']()).toBe(true);
      expect(await owner['appendCollectionWorks'](['other'])).toBe(false);
      const item = personalWork;
      client.listLibrary.mockResolvedValueOnce({ items: [item], total: 41 });
      owner['retryCollection']();
      owner['retryCollection']();
      await vi.runAllTimersAsync();
      expect(owner['collectionRefresh']()).toBe(false);
      expect(owner['results']()?.items).toEqual([item]);
      expect(client.listLibrary).toHaveBeenCalledTimes(4);
      expect(client.changeCollection).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledExactlyOnceWith(
        ['/collections/c'],
        expect.objectContaining({
          replaceUrl: true,
          queryParams: expect.objectContaining({ page: 1, size: 12 }),
        }),
      );
    } finally {
      fixture.destroy();
      vi.useRealTimers();
    }
  });

  it('offers only the saved saga destination after a failed navigation', async () => {
    client.changeSaga.mockResolvedValue('saved');
    vi.mocked(TestBed.inject(Router).navigate).mockResolvedValue(false);
    const fixture = TestBed.createComponent(Sagas);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance['busy']()).toBe(false));
    const owner = fixture.componentInstance;
    owner['beginEdit']();
    owner['name'].set('Draft');
    await owner['save']();
    await owner['save']();
    fixture.detectChanges();
    expect(client.changeSaga).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.querySelector('a[href="/catalog/sagas/saved"]')).toBeTruthy();
  });

  it('discards a lookup after Cancel and immediate reopening', async () => {
    const fixture = TestBed.createComponent(WorkPicker);
    const picker = fixture.componentInstance;
    const slow = deferred<unknown>();
    fixture.componentRef.setInput(
      'find',
      vi
        .fn()
        .mockReturnValueOnce(slow.promise)
        .mockResolvedValue({ items: [work], total: 1 }),
    );
    fixture.componentRef.setInput('apply', vi.fn());
    fixture.detectChanges();
    picker.open();
    picker['cancel']();
    picker.open();
    await fixture.whenStable();
    slow.resolve({ items: [], total: 0 });
    await slow.promise;
    expect(picker['pickerItems']()).toEqual([work]);
  });

  it('freezes the submitted picker set through refusal and restores the action', async () => {
    const fixture = TestBed.createComponent(WorkPicker);
    const picker = fixture.componentInstance;
    const write = deferred<boolean>();
    const apply = vi.fn(() => write.promise);
    const find = vi.fn().mockResolvedValue({ items: [work, { ...work, id: 'other' }], total: 13 });
    fixture.componentRef.setInput('find', find);
    fixture.componentRef.setInput('apply', apply);
    fixture.detectChanges();
    picker.open();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    const dialog = root.querySelector('dialog')!;
    const submit = root.querySelector<HTMLButtonElement>('.primary')!;
    root.querySelector<HTMLInputElement>('[type=checkbox]')!.click();
    fixture.detectChanges();
    submit.focus();
    submit.click();
    submit.dispatchEvent(new Event('click'));
    fixture.detectChanges();
    expect(apply).toHaveBeenCalledExactlyOnceWith([work.id]);
    expect(root.querySelectorAll('input:enabled,button:enabled')).toHaveLength(0);
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(root.querySelector('[role=status]')?.textContent?.trim()).toBeTruthy();
    picker['toggle']('other', true);
    await picker['lookup']('late', 1);
    picker.open();
    expect(find).toHaveBeenCalledTimes(1);
    expect([...picker['picked']()]).toEqual([work.id]);
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(dialog.open).toBe(true);
    write.resolve(false);
    await fixture.whenStable();
    expect(root.querySelectorAll('[role=alert]')).toHaveLength(1);
    expect(root.querySelectorAll(':checked')).toHaveLength(1);
    expect(document.activeElement).toBe(submit);
    expect(submit.disabled).toBe(false);
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    fixture.detectChanges();
    expect(root.querySelector('[role=alert]')).toBeNull();
    find.mockRejectedValueOnce({ code: 'busy' });
    picker.open();
    await fixture.whenStable();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('Could not load');
    expect(root.querySelector('.picker-results li')).toBeNull();
    expect(root.querySelectorAll(':checked')).toHaveLength(0);
  });

  it('allows replacement searches, blocks Apply until the latest page and drops stale reads', async () => {
    const fixture = TestBed.createComponent(WorkPicker);
    const picker = fixture.componentInstance;
    const old = deferred<unknown>();
    const last = deferred<unknown>();
    const find = vi
      .fn()
      .mockResolvedValueOnce({ items: [work], total: 13 })
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(last.promise);
    const apply = vi.fn().mockResolvedValue(true);
    fixture.componentRef.setInput('find', find);
    fixture.componentRef.setInput('apply', apply);
    fixture.detectChanges();
    picker.open();
    await fixture.whenStable();
    const dialog: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
    picker['toggle'](work.id, true);
    const stale = picker['lookup']('first', 0);
    const latest = picker['lookup']('second', 1);
    await picker['append'](dialog);
    expect(apply).not.toHaveBeenCalled();
    last.resolve({ items: [{ ...work, id: 'page-two' }], total: 13 });
    await latest;
    expect(find).toHaveBeenLastCalledWith('second', 1, 12);
    picker['toggle']('page-two', true);
    await picker['append'](dialog);
    expect(apply).toHaveBeenCalledExactlyOnceWith([work.id, 'page-two']);
    expect(dialog.open).toBe(false);
    old.reject(new Error('late'));
    await stale;
    expect(picker['failed']()).toBe(false);
    expect(picker['pickerItems']()[0].id).toBe('page-two');
  });

  it('cancels the collection confirmation back to the draft with safe focus', async () => {
    const fixture = TestBed.createComponent(CollectionEditor);
    const editor = fixture.componentInstance;
    const apply = vi.fn();
    fixture.componentRef.setInput('collections', []);
    fixture.componentRef.setInput('apply', apply);
    fixture.detectChanges();
    editor.open({ id: 'c', name: 'Old', work_count: 1, contains_entry: false });
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const dialog = root.querySelector('dialog')!;
    enter(root.querySelector('input')!, 'New');
    for (const escape of [true, false]) {
      root.querySelector<HTMLButtonElement>('.delete-collection')!.click();
      fixture.detectChanges();
      const cancel = root.querySelector<HTMLButtonElement>('.secondary')!;
      expect(document.activeElement).toBe(cancel);
      if (escape) dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
      else cancel.click();
      fixture.detectChanges();
      expect(dialog.open).toBe(true);
      expect(document.activeElement).toBe(root.querySelector('.delete-collection'));
      expect(root.querySelector('input')?.value).toBe('New');
    }
    expect(apply).not.toHaveBeenCalled();
  });

  it('reveals invalid title, date and numeric fields in document order without erasing a refusal', async () => {
    route.snapshot.routeConfig.path = 'catalog/new';
    const fixture = TestBed.createComponent(Catalog);
    fixture.detectChanges();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    openManual(root);
    fixture.detectChanges();
    enter(root.querySelector<HTMLSelectElement>('.catalog-form select')!, 'MANGA');
    fixture.detectChanges();
    const title = root.querySelector<HTMLInputElement>('.primary-title input')!;
    const date = root.querySelector<HTMLInputElement>('input[maxlength="10"]')!;
    const chapters = root.querySelector<HTMLInputElement>('#field-chapters_count')!;
    enter(date, '2025-1');
    enter(chapters, '-1');
    const invalid = async (field: HTMLInputElement) => {
      await fixture.componentInstance['save']();
      fixture.detectChanges();
      expect(document.activeElement).toBe(field);
      expect(field.getAttribute('aria-invalid')).toBe('true');
      expect(field.getAttribute('aria-label')).toBe(
        field.labels?.[0]?.firstChild?.textContent?.trim(),
      );
      expect(
        document.getElementById(field.getAttribute('aria-describedby')!)?.textContent?.trim(),
      ).toBeTruthy();
      expect(root.querySelectorAll('.numeric-error[role=alert]')).toHaveLength(0);
    };
    await invalid(title);
    enter(title, 'Test');
    await invalid(date);
    const help = root.querySelector('#error-release_date')!;
    expect(help.textContent).toContain('valid date as YYYY, YYYY-MM or YYYY-MM-DD');
    fixture.componentInstance['i18n'].setLanguage('fr');
    fixture.detectChanges();
    expect(help.textContent).toContain('date valide au format AAAA, AAAA-MM ou AAAA-MM-JJ');
    expect(date.value).toBe('2025-1');
    fixture.componentInstance['i18n'].setLanguage('en');
    expect(title.hasAttribute('aria-invalid')).toBe(false);
    enter(date, '2025');
    await invalid(chapters);
    expect(client.create).not.toHaveBeenCalled();
    enter(chapters, '1');
    client.create.mockRejectedValueOnce({ code: 'busy' });
    await fixture.componentInstance['save']();
    fixture.detectChanges();
    const refusal = fixture.componentInstance['error']();
    expect(refusal).toBeTruthy();
    enter(title, '');
    await invalid(title);
    enter(title, 'Fixed');
    fixture.detectChanges();
    expect(fixture.componentInstance['error']()).toBe(refusal);
    expect(chapters.value).toBe('1');
    client.create.mockRejectedValueOnce({ code: 'invalid_field', field: 'release_date' });
    await invalid(date);
    enter(title, '');
    await invalid(title);
    expect(date.getAttribute('aria-invalid')).toBe('true');
    enter(date, '2024');
    fixture.detectChanges();
    expect(date.hasAttribute('aria-invalid')).toBe(false);
    expect(title.getAttribute('aria-invalid')).toBe('true');
  });

  async function showWorkInCatalog() {
    activeContext.set(profile);
    client.list.mockResolvedValue({ items: [work], total: 1 });
    const fixture = TestBed.createComponent(Catalog);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const button = root.querySelector<HTMLButtonElement>('[aria-label="Add Book to my library"]')!;
    return { fixture, root, button };
  }

  it('matches the Rust publication eligibility matrix and warns only about populated drafts', () => {
    const form = TestBed.createComponent(Catalog).componentInstance;
    for (const [type, format, serial] of [
      ['BOOK', null, false],
      ['FILM', null, false],
      ['SERIES', null, true],
      ['ANIME', null, true],
      ['MANGA', 'SERIES', true],
      ['MANGA', 'ONE_SHOT', false],
      ['COMICS', 'SERIES', true],
      ['COMICS', 'STANDALONE_ALBUM', false],
    ] as const) {
      form['type'] = type;
      form['publicationFormat'] = format;
      for (const [state, needsSerial, permitsEnd] of [
        [null, false, true],
        ['UPCOMING', false, false],
        ['ONGOING', true, false],
        ['HIATUS', true, false],
        ['COMPLETE', false, true],
        ['CANCELED', false, true],
      ] as const) {
        form['releaseState'] = state;
        expect(state === null || form['allowedStates'].includes(state)).toBe(
          serial || !needsSerial,
        );
        expect(form['showEndDate']).toBe(serial && permitsEnd);
        for (const end of ['', '2025']) {
          form['endDate'] = end;
          expect(form['removedFields'].includes('end_date')).toBe(!!end && !(serial && permitsEnd));
          expect(form['removedFields'].includes('release_state')).toBe(!serial && needsSerial);
        }
      }
    }
    form['type'] = 'MANGA';
    form['publicationFormat'] = 'ONE_SHOT';
    form['values'] = { volume_count: '0', chapters_count: '0' };
    expect(form['removedFields']).toEqual(
      expect.arrayContaining(['volume_count', 'chapters_count']),
    );
  });

  it('compares saga homonyms in both the draft and the association dialog', () => {
    const form = TestBed.createComponent(Catalog).componentInstance;
    const sagas = ['Été du large', 'ÉTÉ  DU LARGE'].map((name, id) => ({
      name,
      id: String(id),
      work_count: 1,
    }));
    form['sagas'].set(sagas);
    const detail = TestBed.createComponent(WorkDetail).componentInstance;
    detail['sagas'].set(sagas);
    for (const [name, matches] of [
      ['E\u0301te\u0301\t du large', true],
      ['Été\u0085du large', true],
      ['Été\ufeffdu large', false],
    ] as const) {
      form['draftNewSaga'].set(name);
      form['draftSagaSearch'].set(name);
      detail['sagaSearch'].set(name);
      for (const results of [
        form['draftSagaHomonyms'],
        form['filteredDraftSagas'],
        detail['matchingWorkSagas'],
        detail['homonymousSagas'],
      ]) {
        expect(results()).toEqual(matches ? sagas : []);
      }
    }
  });

  it('keeps entered saga spelling on create and selects a matching id on reuse', async () => {
    const form = TestBed.createComponent(Catalog).componentInstance;
    const name = '\ufeffÉté  du large\ufeff';
    const entered = '\u0085' + name + '\t';
    form['draftNewSaga'].set(entered);
    expect(form['draftSagaChanges']()?.create).toBe(name);
    form['draftNewSaga'].set('');
    form['selectDraftSaga']('existing', true);
    expect(form['draftSagaChanges']()).toEqual({ add: ['existing'], remove: [], create: null });
    const detail = TestBed.createComponent(WorkDetail).componentInstance;
    detail['sagaSearch'].set(entered);
    client.changeSaga.mockResolvedValue('new');
    detail['createWorkSaga'](document.createElement('dialog'), work);
    expect(client.changeSaga).toHaveBeenCalledWith({ action: 'create', name, work_ids: [work.id] });

    const editor = TestBed.createComponent(Sagas).componentInstance;
    const saga = { name: 'Été du large', id: 'existing', work_count: 1 };
    editor['sagas'].set([saga]);
    editor['search'].set('E\u0301té\u0085DU');
    expect(editor['visibleSagas']()).toEqual([saga]);
    editor['beginEdit']();
    editor['name'].set('Été\u0085du large');
    expect(editor['duplicateNames']()).toEqual([saga]);
    editor['name'].set('\u0085');
    await editor['save']();
    expect(client.changeSaga).toHaveBeenCalledTimes(1);
    editor['name'].set(entered);
    expect(editor['duplicateNames']()).toEqual([]);
    await editor['save']();
    expect(client.changeSaga).toHaveBeenLastCalledWith({ action: 'create', name, work_ids: [] });
  });

  function deferAdd() {
    let resolve!: (result: LibraryAddResult) => void;
    client.add.mockReturnValue(
      new Promise<LibraryAddResult>((done) => {
        resolve = done;
      }),
    );
    return resolve;
  }

  it('adds a catalog work once without leaving the filtered results', async () => {
    route.snapshot.queryParamMap = convertToParamMap({ title: 'Book' });
    const resolveAdd = deferAdd();
    const { fixture, root, button } = await showWorkInCatalog();
    const link = root.querySelector('.catalog-card');
    expect(button.parentElement?.matches('li')).toBe(true);
    expect(button.parentElement).toBe(link?.parentElement);

    button.click();
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
    button.click();
    expect(client.add).toHaveBeenCalledExactlyOnceWith(work.id, profile);

    resolveAdd(addedWork);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('.catalog-card')?.textContent).toContain('In my library');
    expect(root.querySelector('[aria-label="Add Book to my library"]')).toBeNull();
    expect(root.querySelector('[role="status"].visually-hidden')?.textContent).toContain(
      'Existing title added to your library.',
    );
    expect(root.querySelector<HTMLInputElement>('input[type=search]')?.value).toBe('Book');
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();

    client.list.mockResolvedValue({ items: [addedWork.media], total: 1 });
    route.snapshot.queryParamMap = convertToParamMap({ title: 'Book', size: '4' });
    queryParamMap.next(route.snapshot.queryParamMap);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('[role="status"].visually-hidden')?.textContent).toContain(
      'Existing title added to your library.',
    );
  });

  it.each([
    ['busy', 'Vault is busy. Please try again.'],
    ['stale_context', 'The active profile changed. Open the title again to continue.'],
  ])('restores the add action after an IPC error (%s)', async (code, message) => {
    client.add.mockRejectedValue({ code });
    const { fixture, root, button } = await showWorkInCatalog();
    button.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.textContent).toContain(message);
    expect(root.querySelector('.catalog-card')?.textContent).not.toContain('In my library');
    expect(button.disabled).toBe(false);
  });

  it('ignores a pending add response after switching profiles', async () => {
    const resolveAdd = deferAdd();
    const { fixture, root, button } = await showWorkInCatalog();
    button.click();
    activeContext.set({ profile_id: 'other-profile-id', generation: '2' });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    resolveAdd(addedWork);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('.catalog-card')?.textContent).not.toContain('In my library');
    expect(root.querySelector('[aria-label="Add Book to my library"]:enabled')).not.toBeNull();
  });

  it('keeps blocked deletion focusable and explains the restriction on activation', async () => {
    route.snapshot.routeConfig.path = 'catalog/:id';
    route.snapshot.paramMap = convertToParamMap({ id: work.id });
    client.get.mockResolvedValue(addedWork.media);
    const fixture = TestBed.createComponent(WorkDetail);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const button = root.querySelector<HTMLButtonElement>(
      'button[aria-disabled="true"][aria-describedby="delete-restriction"]',
    )!;
    const explanation = root.querySelector('#delete-restriction');
    button.focus();
    expect(document.activeElement).toBe(button);
    button.click();
    expect(document.activeElement).toBe(explanation);
    expect(root.querySelector('dialog[open]')).toBeNull();
    expect(client.delete).not.toHaveBeenCalled();
  });
  it('lists works and restores filters from the route', async () => {
    client.list.mockResolvedValue({ items: [], total: 30 });
    route.snapshot.queryParamMap = convertToParamMap({
      title: '100%',
      page: '2',
      media_type: 'FILM',
    });
    const fixture = TestBed.createComponent(Catalog);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(client.list).toHaveBeenCalledWith(
      expect.objectContaining({ title: '100%', page: 2, media_type: 'FILM' }),
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No results found');
    const selects = (fixture.nativeElement as HTMLElement).querySelectorAll('select');
    expect(selects[0].value).toBe('FILM');
  });
  it('sends exact decimal input as text and no floating point conversion', async () => {
    route.snapshot.routeConfig.path = 'catalog/new';
    client.create.mockResolvedValue({ id: 'id', created_at: 'now', input: {} });
    const fixture = TestBed.createComponent(Catalog);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    openManual(root);
    fixture.detectChanges();
    const type = root.querySelector<HTMLSelectElement>('.catalog-form select')!;
    type.value = 'FILM';
    type.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const title = root.querySelector('input[required]') as HTMLInputElement;
    title.value = 'Film';
    title.dispatchEvent(new Event('input'));
    const runtime = root.querySelector('#field-duration') as HTMLInputElement;
    runtime.value = '120';
    runtime.dispatchEvent(new Event('input'));
    root
      .querySelector('.catalog-form form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    expect(client.create).toHaveBeenCalledWith(
      expect.objectContaining({
        release_state: null,
        details: expect.objectContaining({ media_type: 'FILM', duration: 120 }),
      }),
    );
  });
  it.each([
    ['BOOK', 'page_count'],
    ['FILM', 'duration'],
    ['SERIES', 'seasons_count'],
    ['SERIES', 'episodes_count'],
    ['ANIME', 'episodes_count'],
    ['MANGA', 'chapters_count'],
    ['MANGA', 'volume_count'],
  ])(
    'rejects a negative catalog value in %s.%s and accepts a valid value',
    async (mediaType, field) => {
      route.snapshot.routeConfig.path = 'catalog/new';
      client.create.mockResolvedValue({ id: 'id' });
      const fixture = TestBed.createComponent(Catalog);
      fixture.detectChanges();
      await fixture.whenStable();
      const root = fixture.nativeElement as HTMLElement;
      openManual(root);
      fixture.detectChanges();
      const type = root.querySelector<HTMLSelectElement>('.catalog-form select')!;
      type.value = mediaType;
      type.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      const set = (input: HTMLInputElement, value: string) => {
        input.value = value;
        input.dispatchEvent(new Event('input'));
      };
      const submit = () =>
        root
          .querySelector('.catalog-form form')!
          .dispatchEvent(new Event('submit', { cancelable: true }));
      set(root.querySelector<HTMLInputElement>('input[required]')!, 'Valid title');
      const input = root.querySelector<HTMLInputElement>('#field-' + field)!;
      set(input, '-1');
      submit();
      fixture.detectChanges();
      expect(client.create).not.toHaveBeenCalled();
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(root.querySelector('#numeric-error-' + field)?.textContent).toContain('must be');
      const validValue = field === 'page_count' || field === 'duration' ? 1 : 0;
      set(input, String(validValue));
      submit();
      await fixture.whenStable();
      expect(client.create).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          details: expect.objectContaining({ [field]: validValue }),
        }),
      );
    },
  );

  it('restores a genre after its options arrive asynchronously', async () => {
    let resolve!: (genres: string[]) => void;
    client.genres.mockReturnValue(
      new Promise<string[]>((done) => {
        resolve = done;
      }),
    );
    route.snapshot.queryParamMap = convertToParamMap({ genre: 'DRAMA' });
    const fixture = TestBed.createComponent(Catalog);
    fixture.detectChanges();
    const select = fixture.nativeElement.querySelector(
      'select[aria-label="Genre filter"]',
    ) as HTMLSelectElement;
    expect(select.value).toBe('');
    resolve(['ACTION', 'DRAMA']);
    await Promise.resolve();
    fixture.detectChanges();
    expect(select.value).toBe('DRAMA');
  });
  it('selects the persisted enum in the dynamically rendered edit form', async () => {
    route.snapshot.routeConfig.path = 'catalog/:id/edit';
    route.snapshot.paramMap = convertToParamMap({ id: 'a' });
    client.get.mockResolvedValue({
      id: 'a',
      created_at: 'now',
      input: {
        title: 'Anime',
        description: null,
        release_date: null,
        end_date: null,
        release_state: 'COMPLETE',
        genres: [],
        details: {
          media_type: 'ANIME',
          studios: [],
          seasons_count: null,
          episodes_count: null,
          episode_duration: null,
          source_material: 'MANGA',
        },
      },
    });
    const fixture = TestBed.createComponent(Catalog);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const select = fixture.nativeElement.querySelector(
      '#field-source_material',
    ) as HTMLSelectElement;
    expect(select.value).toBe('MANGA');
  });
  it('does not expose a create form when loading an existing work fails', async () => {
    route.snapshot.routeConfig.path = 'catalog/:id/edit';
    route.snapshot.paramMap = convertToParamMap({ id: 'missing' });
    client.get.mockRejectedValue({ code: 'missing_media' });
    const fixture = TestBed.createComponent(Catalog);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('This title is no longer available.');
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
    await (fixture.componentInstance as unknown as { save(): Promise<void> }).save();
    expect(client.create).not.toHaveBeenCalled();
    expect(client.update).not.toHaveBeenCalled();
  });
  it('clears prior results when a changed filter fails to load', async () => {
    client.list.mockResolvedValueOnce({
      items: [
        {
          id: 'a',
          input: {
            title: 'Old work',
            details: { media_type: 'BOOK' },
            release_state: 'COMPLETE',
            release_date: null,
          },
        },
      ],
      total: 1,
    });
    const fixture = TestBed.createComponent(Catalog);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Old work');
    client.list.mockRejectedValueOnce({ code: 'busy' });
    route.snapshot.queryParamMap = convertToParamMap({ media_type: 'FILM' });
    queryParamMap.next(route.snapshot.queryParamMap);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Old work');
    expect(fixture.nativeElement.textContent).toContain('Vault is busy');
  });
  it('debounces title search while typing and resets the page', async () => {
    vi.useFakeTimers();
    try {
      route.snapshot.queryParamMap = convertToParamMap({ page: '2' });
      const fixture = TestBed.createComponent(Catalog);
      fixture.detectChanges();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const component = fixture.componentInstance as unknown as {
        searchTitle(value: string): void;
      };
      component.searchTitle('A');
      vi.advanceTimersByTime(200);
      component.searchTitle('AB');
      vi.advanceTimersByTime(299);
      expect(navigate).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(navigate).toHaveBeenCalledExactlyOnceWith(['/catalog'], {
        queryParams: expect.objectContaining({ title: 'AB', page: 0 }),
        replaceUrl: true,
      });
      fixture.destroy();
    } finally {
      vi.useRealTimers();
    }
  });
  it('keeps current results when typing returns to the current title filter', async () => {
    vi.useFakeTimers();
    try {
      route.snapshot.queryParamMap = convertToParamMap({ title: 'Book' });
      client.list.mockResolvedValue({ items: [], total: 0 });
      const fixture = TestBed.createComponent(Catalog);
      fixture.detectChanges();
      await Promise.resolve();
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      expect(root.textContent).toContain('No results found');
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(false);
      const search = root.querySelector<HTMLInputElement>('input[type=search]')!;
      search.value = 'Books';
      search.dispatchEvent(new Event('input'));
      vi.advanceTimersByTime(200);
      search.value = 'Book';
      search.dispatchEvent(new Event('input'));
      vi.advanceTimersByTime(300);
      fixture.detectChanges();
      expect(navigate).not.toHaveBeenCalled();
      expect(root.textContent).toContain('No results found');
      fixture.destroy();
    } finally {
      vi.useRealTimers();
    }
  });
  it('cancels a pending title search when browser Back starts and restores the route title', () => {
    vi.useFakeTimers();
    try {
      const router = TestBed.inject(Router);
      const events = new Subject<NavigationStart>();
      vi.spyOn(router, 'events', 'get').mockReturnValue(events);
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      route.snapshot.queryParamMap = convertToParamMap({ title: 'Book', page: '1' });
      const fixture = TestBed.createComponent(Catalog);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const search = root.querySelector<HTMLInputElement>('input[type=search]')!;
      search.value = 'Books';
      search.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      events.next(new NavigationStart(2, '/catalog?title=Book&page=0', 'popstate'));
      vi.advanceTimersByTime(300);
      expect(navigate).not.toHaveBeenCalled();
      route.snapshot.queryParamMap = convertToParamMap({ title: 'Book', page: '0' });
      queryParamMap.next(route.snapshot.queryParamMap);
      fixture.detectChanges();
      expect(search.value).toBe('Book');
      expect(client.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ title: 'Book', page: 0 }),
      );
      fixture.destroy();
    } finally {
      vi.useRealTimers();
    }
  });
  it('restores film type and publication status after asynchronous edit load and preserves both on save', async () => {
    route.snapshot.routeConfig.path = 'catalog/:id/edit';
    route.snapshot.paramMap = convertToParamMap({ id: 'film-id' });
    let resolve!: (value: unknown) => void;
    client.get.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const film = {
      id: 'film-id',
      created_at: 'now',
      input: {
        title: 'Film',
        description: null,
        release_date: null,
        end_date: null,
        release_state: 'COMPLETE',
        genres: [],
        details: {
          media_type: 'FILM',
          directors: [],
          duration: 100,
        },
      },
    };
    client.update.mockResolvedValue(film);
    const fixture = TestBed.createComponent(Catalog);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
    resolve(film);
    await fixture.whenStable();
    fixture.detectChanges();
    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    expect(form.querySelector('.readonly-field[data-media-type=FILM]')?.textContent).toContain(
      'Film',
    );
    expect(form.querySelectorAll('select')).toHaveLength(1);
    expect(form.querySelector('select')?.value).toBe('COMPLETE');
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    expect(client.create).not.toHaveBeenCalled();
    expect(client.update).toHaveBeenCalledWith(
      'film-id',
      expect.objectContaining({
        release_state: 'COMPLETE',
        details: expect.objectContaining({ media_type: 'FILM', duration: 100 }),
      }),
    );
  });
  it('clears secondary filters while preserving search and resetting pagination', async () => {
    client.list.mockResolvedValue({ items: [], total: 30 });
    route.snapshot.queryParamMap = convertToParamMap({
      title: 'Book',
      page: '2',
      media_type: 'BOOK',
      genre: 'ACTION',
    });
    const fixture = TestBed.createComponent(Catalog);
    fixture.detectChanges();
    await fixture.whenStable();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const root = fixture.nativeElement as HTMLElement;
    const toggle = root.querySelector<HTMLButtonElement>('.filter-toggle')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.textContent).toContain('2');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    root.querySelector<HTMLButtonElement>('.clear-filters')!.click();
    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith(['/catalog'], {
      queryParams: expect.objectContaining({
        title: 'Book',
        page: 0,
        media_type: null,
        genre: null,
      }),
      replaceUrl: false,
    });
  });
  it('searches and removes selected genres while retaining stable codes in the request', async () => {
    route.snapshot.routeConfig.path = 'catalog/new';
    client.genres.mockResolvedValue(['ACTION', 'SCI-FI', 'SLICE OF LIFE']);
    client.create.mockResolvedValue({ id: 'id' });
    const fixture = TestBed.createComponent(Catalog);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    openManual(root);
    fixture.detectChanges();
    const disclosure = root.querySelector<HTMLDetailsElement>('.genre-picker details')!;
    expect(disclosure.open).toBe(false);
    disclosure.open = true;
    const search = disclosure.querySelector<HTMLInputElement>('input[type=search]')!;
    const type = (value: string) => {
      search.value = value;
      search.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    type('sci');
    expect(disclosure.querySelectorAll('input[type=checkbox]')).toHaveLength(1);
    disclosure.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    fixture.detectChanges();
    const chip = root.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove Science fiction"]',
    );
    expect(chip).not.toBeNull();
    type('slice of');
    disclosure.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    fixture.detectChanges();
    chip!.click();
    expect(document.activeElement).toBe(disclosure.querySelector('summary'));
    const title = root.querySelector<HTMLInputElement>('input[required]')!;
    title.value = 'Book';
    title.dispatchEvent(new Event('input'));
    root
      .querySelector('.catalog-form form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    expect(client.create).toHaveBeenCalledWith(
      expect.objectContaining({ genres: ['SLICE OF LIFE'] }),
    );
  });
  it('shows only populated film details and formats the runtime and date', async () => {
    route.snapshot.routeConfig.path = 'catalog/:id';
    route.snapshot.paramMap = convertToParamMap({ id: 'film-id' });
    client.get.mockResolvedValue({
      id: 'film-id',
      input: {
        title: 'Film',
        description: null,
        release_date: { precision: 'day', year: 2024, month: 4, day: 4 },
        end_date: null,
        release_state: 'COMPLETE',
        genres: [],
        details: {
          media_type: 'FILM',
          directors: [],
          duration: 120,
        },
      },
    });
    const fixture = TestBed.createComponent(WorkDetail);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const details = (fixture.nativeElement as HTMLElement).querySelector('dl')!;
    expect(details.textContent).toContain('120 minutes');
    expect(details.querySelector('time')?.dateTime).toBe('2024-04-04');
    expect(details.querySelectorAll('dd')).toHaveLength(2);
    expect(details.textContent).not.toContain('End date');
  });
  it('resizes desktop pages while preserving the first visible item', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(Catalog);
    vi.spyOn(fixture.nativeElement, 'getBoundingClientRect').mockReturnValue({
      width: 1200,
    } as DOMRect);
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1440);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(1100);
    fixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();
    const component = fixture.componentInstance as unknown as {
      query: CatalogQuery;
      resizePage(): void;
    };
    component.query = { ...component.query, page: 2, size: 10 };
    component.resizePage();
    expect(component.query.size).toBe(12);
    expect(component.query.page).toBe(1);
    fixture.destroy();
    vi.useRealTimers();
  });
  it('caps invalid pages and displays no unnecessary pagination', async () => {
    route.snapshot.queryParamMap = convertToParamMap({ page: '9999999999', size: '10' });
    const fixture = TestBed.createComponent(Catalog);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(client.list).toHaveBeenCalledWith(expect.objectContaining({ page: 214748364 }));
    expect((fixture.nativeElement as HTMLElement).querySelector('.pagination')).toBeNull();
  });
  it('marks successful creation as a transient navigation', async () => {
    route.snapshot.routeConfig.path = 'catalog/new';
    client.create.mockResolvedValue({ id: 'new-id' });
    const fixture = TestBed.createComponent(Catalog);
    fixture.detectChanges();
    openManual(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const component = fixture.componentInstance as unknown as {
      title: string;
      save(): Promise<void>;
    };
    component.title = 'New work';
    await component.save();
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
      ['/catalog', 'new-id'],
      expect.objectContaining({ info: 'created', queryParamsHandling: 'preserve' }),
    );
  });

  it('only retries opening the confirmed title after failed and cancelled navigation', async () => {
    client.create.mockResolvedValue(work);
    const { fixture, root, query } = await showDiscovery('catalog/new');
    enter(query, 'Book');
    openManual(root);
    fixture.detectChanges();
    const navigate = vi
      .mocked(TestBed.inject(Router).navigate)
      .mockRejectedValueOnce(new Error('chunk unavailable'))
      .mockResolvedValueOnce(false);
    const submit = button(root, 'Create');
    submit.click();
    submit.click();
    await fixture.whenStable();
    expect(root.textContent).toContain('The title was saved, but its details could not be opened.');
    expect(root.querySelector('.catalog-form')).toBeNull();
    expect(document.activeElement).toBe(button(root, 'Open details'));
    button(root, 'Open details').click();
    await fixture.whenStable();
    expect(root.textContent).toContain('The title was saved.');
    expect(root.textContent).not.toContain('could not be opened');
    button(root, 'Open details').click();
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledTimes(3);
    for (const [path, extras] of navigate.mock.calls) {
      expect(path).toEqual(['/catalog', work.id]);
      expect(extras).toMatchObject({ info: 'created', queryParamsHandling: 'preserve' });
    }
    expect(client.create).toHaveBeenCalledOnce();
    expect(client.reviewIdentity).not.toHaveBeenCalled();
  });

  it('does not replace another navigation or report a failed import when that navigation is cancelled', async () => {
    const { fixture, root, query } = await showDiscovery('catalog/new');
    const router = TestBed.inject(Router);
    const pending = signal<ReturnType<Router['currentNavigation']>>({ id: 9 } as NonNullable<
      ReturnType<Router['currentNavigation']>
    >);
    vi.spyOn(router, 'currentNavigation').mockImplementation(() => pending());
    client.create.mockResolvedValue(work);
    enter(query, 'Book');
    openManual(root);
    fixture.detectChanges();
    button(root, 'Create').click();
    await fixture.whenStable();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(root.querySelector('#write-result,.catalog-form')).toBeNull();
    pending.set(null);
    await fixture.whenStable();
    expect(root.querySelector('#write-result')?.textContent?.trim()).toBe('The title was saved.');
    button(root, 'Open details').click();
    expect(router.navigate).toHaveBeenCalledOnce();
    expect(client.create).toHaveBeenCalledOnce();
  });

  it('keeps a confirmed local addition across an equivalent profile refresh and retires it on profile change', async () => {
    client.list.mockResolvedValue({ items: [work], total: 1 });
    let finish!: (value: LibraryAddResult) => void;
    client.add.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { fixture, root, query } = await showDiscovery();
    enter(query, 'Book');
    const selector = '[aria-label="Add Book to my library"]';
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector(selector)).toBeTruthy();
    });
    vi.mocked(TestBed.inject(Router).navigate).mockRejectedValueOnce(new Error('chunk'));
    root.querySelector<HTMLButtonElement>(selector)!.click();
    activeContext.set({ ...profile });
    finish(addedWork);
    await fixture.whenStable();
    expect(root.textContent).toContain('Existing title added to your library.');
    expect(root.querySelector(selector)).toBeNull();
    activeContext.set({ ...profile, generation: '2' });
    await fixture.whenStable();
    expect(root.querySelector('#write-result,.catalog-form')).toBeNull();
    expect(client.add).toHaveBeenCalledOnce();
  });

  it.each([{ code: 'busy' }, new Error('lost acknowledgement')])(
    'does not infer creation from a rejected response %s',
    async (failure) => {
      client.create.mockRejectedValue(failure);
      const { fixture, root, query } = await showDiscovery('catalog/new');
      enter(query, 'Book');
      openManual(root);
      fixture.detectChanges();
      button(root, 'Create').click();
      await fixture.whenStable();
      expect(root.querySelector('main [role=alert]')?.textContent).toBeTruthy();
      expect(root.querySelector('#write-result')).toBeNull();
      expect(root.querySelector<HTMLInputElement>('.primary-title input')?.value).toBe('Book');
      expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    },
  );

  it.each([false, true])(
    'explains an unacknowledged creation regardless of simulated mutation (%s)',
    async (applied) => {
      const genres = deferred<string[]>();
      client.genres.mockReturnValueOnce(genres.promise);
      let mutations = 0;
      client.create.mockImplementationOnce(async () => {
        if (applied) mutations++;
        throw new Error('lost');
      });
      const { fixture, root, query } = await showDiscovery('catalog/new');
      enter(query, 'Book');
      openManual(root);
      fixture.detectChanges();
      button(root, 'Create').click();
      await fixture.whenStable();
      genres.reject({ code: 'busy' });
      await Promise.resolve();
      await fixture.whenStable();
      expect(root.querySelectorAll('main [role=alert]')).toHaveLength(1);
      expect(root.querySelector('[role=alert]')?.textContent).toContain('already in the catalog');
      expect(root.querySelector<HTMLInputElement>('.primary-title input')?.value).toBe('Book');
      expect(client.create).toHaveBeenCalledOnce();
      expect(mutations).toBe(Number(applied));
      expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    },
  );

  it.each([false, true])(
    'recovers lost creation focus without overriding another control (moved: %s)',
    async (moved) => {
      const pending = deferred<Media>();
      client.create.mockReturnValueOnce(pending.promise);
      const { fixture, root, query } = await showDiscovery('catalog/new');
      enter(query, 'Book');
      openManual(root);
      fixture.detectChanges();
      const submit = button(root, 'Create');
      submit.focus();
      submit.click();
      fixture.detectChanges();
      submit.blur();
      const other = root.appendChild(document.createElement('button'));
      if (moved) other.focus();
      pending.reject({ code: 'busy' });
      await Promise.resolve();
      await fixture.whenStable();
      expect(document.activeElement).toBe(moved ? other : root.querySelector('.catalog-form h1'));
      expect(root.querySelectorAll('main > [role=alert]')).toHaveLength(1);
      expect(client.create).toHaveBeenCalledOnce();
    },
  );

  it('reveals a refused identity read without repeating creation', async () => {
    client.create.mockRejectedValueOnce({ code: 'review_required' });
    client.reviewIdentity.mockRejectedValueOnce({ code: 'busy' });
    const { fixture, root, query } = await showDiscovery('catalog/new');
    enter(query, 'Book');
    openManual(root);
    fixture.detectChanges();
    const scroll = vi.fn();
    const previous = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scroll;
    try {
      button(root, 'Create').click();
      await fixture.whenStable();
      expect(root.querySelector('[role=alert]')?.textContent).toContain('Vault is busy');
      expect(scroll.mock.instances).toContain(root.querySelector('[role=alert]'));
      expect(client.create).toHaveBeenCalledOnce();
    } finally {
      HTMLElement.prototype.scrollIntoView = previous;
    }
  });

  it('preserves a busy refusal and allows a deliberate creation retry', async () => {
    client.create.mockRejectedValueOnce({ code: 'busy' }).mockResolvedValueOnce(work);
    const { fixture, root, query } = await showDiscovery('catalog/new');
    enter(query, 'Book');
    openManual(root);
    fixture.detectChanges();
    button(root, 'Create').click();
    await fixture.whenStable();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('Vault is busy');
    expect(client.create).toHaveBeenCalledOnce();
    button(root, 'Create').click();
    await fixture.whenStable();
    expect(client.create).toHaveBeenCalledTimes(2);
  });

  it('ignores a creation response from a previous profile generation', async () => {
    let finish!: (value: Media) => void;
    client.create.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { fixture, root, query } = await showDiscovery('catalog/new');
    enter(query, 'Book');
    openManual(root);
    fixture.detectChanges();
    button(root, 'Create').click();
    activeContext.set({ ...profile, generation: '2' });
    finish(work);
    await fixture.whenStable();
    expect(client.create).toHaveBeenCalledOnce();
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    expect(root.querySelector('#write-result')).toBeNull();
  });

  it('keeps the identity decision and retries the existing title without a second confirmation', async () => {
    client.create.mockRejectedValue({ code: 'review_required' });
    client.reviewIdentity.mockResolvedValue({
      token: 'token',
      candidates: [{ ...localTarget, original_title: null }],
      removed_fields: [],
    });
    client.confirmIdentity.mockResolvedValue(work);
    const { fixture, root, query } = await showDiscovery('catalog/new');
    enter(query, 'Book');
    openManual(root);
    fixture.detectChanges();
    const nav = vi
      .mocked(TestBed.inject(Router).navigate)
      .mockRejectedValueOnce(new Error('chunk'));
    button(root, 'Create').click();
    await fixture.whenStable();
    button(root, 'Use existing title').click();
    await fixture.whenStable();
    expect(root.textContent).toContain('The existing title was confirmed');
    expect(root.querySelector('.identity-review')).toBeNull();
    button(root, 'Open details').click();
    await fixture.whenStable();
    expect(nav).toHaveBeenLastCalledWith(
      ['/catalog', work.id],
      expect.objectContaining({ info: 'catalog:reused' }),
    );
    expect(client.confirmIdentity).toHaveBeenCalledOnce();
    expect(client.reviewIdentity).toHaveBeenCalledOnce();
    expect(client.create).toHaveBeenCalledOnce();
  });

  it('keeps the external destination and ignored cover outcome on retry', async () => {
    cover.prepareExternal.mockResolvedValue({ token: 'provider-cover', width: 200, height: 300 });
    cover.preview.mockResolvedValue('blob:provider-cover');
    native.confirmExternal.mockResolvedValue({ kind: 'saved', ...addedWork });
    const { fixture, root } = await openExternalReview('catalog/new');
    const nav = vi
      .mocked(TestBed.inject(Router).navigate)
      .mockRejectedValueOnce(new Error('chunk'));
    enter(root.querySelector<HTMLSelectElement>('.catalog-form select')!, 'COMPLETE');
    button(root, 'Create').click();
    await fixture.whenStable();
    expect(root.textContent).toContain('Existing title added to your library.');
    expect(root.querySelector('#write-result p')?.textContent).toContain(
      'The selected cover was not applied',
    );
    button(root, 'Open details').click();
    await fixture.whenStable();
    expect(nav).toHaveBeenLastCalledWith(
      ['/library', work.id],
      expect.objectContaining({ info: 'library:reused:cover-ignored' }),
    );
    expect(native.confirmExternal).toHaveBeenCalledOnce();
  });

  it.each(['profile', 'generation', 'destroy'])(
    'ignores a local addition after %s changes the context',
    async (change) => {
      client.list.mockResolvedValue({ items: [work], total: 1 });
      let finish!: (value: LibraryAddResult) => void;
      client.add.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      const { fixture, root, query } = await showDiscovery();
      enter(query, 'Book');
      const selector = '[aria-label="Add Book to my library"]';
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(root.querySelector(selector)).toBeTruthy();
      });
      root.querySelector<HTMLButtonElement>(selector)!.click();
      if (change === 'destroy') fixture.destroy();
      else
        activeContext.set(
          change === 'profile'
            ? { ...profile, profile_id: 'other' }
            : { ...profile, generation: '2' },
        );
      finish(addedWork);
      await fixture.whenStable();
      expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
      expect(root.querySelector('#write-result')).toBeNull();
      expect(client.add).toHaveBeenCalledOnce();
    },
  );

  it('keeps the existing library entry and never submits the library form on retry', async () => {
    const { fixture, root, query } = await showDiscovery();
    enter(query, 'Book');
    openManual(root);
    fixture.detectChanges();
    client.createAndAdd.mockResolvedValue({ ...addedWork, outcome: 'already_present' });
    const nav = vi
      .mocked(TestBed.inject(Router).navigate)
      .mockRejectedValueOnce(new Error('chunk'));
    button(root, 'Create').click();
    await fixture.whenStable();
    expect(root.textContent).toContain('This title is already in your library.');
    expect(root.textContent).toContain('The details could not be opened.');
    button(root, 'Open details').click();
    await fixture.whenStable();
    expect(nav).toHaveBeenLastCalledWith(
      ['/library', work.id],
      expect.objectContaining({ info: 'library:already_present' }),
    );
    expect(client.createAndAdd).toHaveBeenCalledOnce();
  });

  it('releases the edit guard and retries only the saved detail', async () => {
    route.snapshot.routeConfig.path = 'catalog/:id/edit';
    route.snapshot.paramMap = convertToParamMap({ id: work.id });
    client.get.mockResolvedValue(work);
    client.update.mockResolvedValue(work);
    const fixture = TestBed.createComponent(Catalog);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    enter(root.querySelector<HTMLInputElement>('.catalog-form input[required]')!, 'Edited title');
    const nav = vi
      .mocked(TestBed.inject(Router).navigate)
      .mockRejectedValueOnce(new Error('chunk'));
    button(root, 'Save').click();
    await fixture.whenStable();
    expect(fixture.componentInstance.canLeaveDraft()).toBe(true);
    expect(root.querySelector('.catalog-form')).toBeNull();
    button(root, 'Open details').click();
    await fixture.whenStable();
    expect(nav).toHaveBeenLastCalledWith(
      ['/catalog', work.id],
      expect.objectContaining({ info: undefined }),
    );
    expect(client.update).toHaveBeenCalledOnce();
  });

  async function showDiscovery(path = 'library/new') {
    activeContext.set(profile);
    route.snapshot.routeConfig.path = path;
    const fixture = TestBed.createComponent(Catalog);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const query = root.querySelector<HTMLInputElement>('#discovery-title')!;
    return { fixture, root, query };
  }

  async function openExternalReview(path?: string, edition?: string) {
    const { fixture, root, query } = await showDiscovery(path);
    enter(query, 'Book');
    fixture.detectChanges();
    button(root, 'Search online').click();
    await fixture.whenStable();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.external-list button')!.click();
    fixture.detectChanges();
    if (edition) {
      enter(root.querySelector<HTMLSelectElement>('.edition-panel select')!, edition);
      fixture.detectChanges();
    }
    button(root, 'Preview title').click();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, root };
  }

  async function findSeries() {
    native.searchExternal.mockResolvedValue({ candidates: [seriesCandidate], partial: false });
    const discovery = await showDiscovery();
    const { fixture, root, query } = discovery;
    root.querySelector<HTMLInputElement>('input[value="SERIES"]')!.click();
    enter(query, 'Breaking Bad');
    fixture.detectChanges();
    button(root, 'Search online').click();
    await fixture.whenStable();
    fixture.detectChanges();
    const result = root.querySelector<HTMLButtonElement>('.external-list button')!;
    return { ...discovery, result };
  }

  it('adds contributors with Enter and the add button and saves the remaining chips in order', async () => {
    client.create.mockResolvedValue(work);
    const { fixture, root, query } = await showDiscovery('catalog/new');
    enter(query, 'Book');
    openManual(root);
    fixture.detectChanges();
    const editor = root.querySelector('app-contributor-input')!;
    const author = root.querySelector<HTMLInputElement>('#field-authors')!;
    enter(author, 'First Author');
    fixture.detectChanges();
    const enterKey = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    author.dispatchEvent(enterKey);
    expect(enterKey.defaultPrevented).toBe(true);
    fixture.detectChanges();
    enter(author, 'Second Author');
    fixture.detectChanges();
    button(editor as HTMLElement, 'Add').click();
    fixture.detectChanges();
    enter(author, 'Third Author');
    fixture.detectChanges();
    author.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    fixture.detectChanges();
    editor.querySelector<HTMLButtonElement>('[aria-label="Remove Second Author"]')!.click();
    fixture.detectChanges();
    expect(
      [...editor.querySelectorAll('.chip button')].map((chip) => chip.getAttribute('aria-label')),
    ).toEqual(['Remove First Author', 'Remove Third Author']);
    button(root, 'Create').click();
    await fixture.whenStable();
    expect(client.create).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({ authors: ['First Author', 'Third Author'] }),
      }),
    );
  });

  it('only asks to discard actual manual changes and keeps the draft when the dialog is canceled', async () => {
    const { fixture, root, query } = await showDiscovery('catalog/new');
    enter(query, 'Book');
    openManual(root);
    fixture.detectChanges();
    const title = root.querySelector<HTMLInputElement>('.catalog-form input[required]')!;
    const genre = root.querySelector<HTMLInputElement>('.genre-option input')!;
    const author = root.querySelector<HTMLInputElement>('#field-authors')!;
    expect(title.value).toBe('Book');
    expect(fixture.componentInstance.canLeaveDraft()).toBe(true);

    enter(title, 'Edited title');
    genre.click();
    enter(author, 'Edited author');
    root.querySelector<HTMLButtonElement>('.discovery-back')!.click();
    const dialog = root.querySelector<HTMLDialogElement>('dialog[open]')!;
    expect(dialog.textContent).toContain('Discard changes?');
    expect(dialog.textContent).toContain('Unsaved changes will be lost.');
    expect(dialog.dispatchEvent(new Event('cancel', { cancelable: true }))).toBe(false);
    await fixture.whenStable();
    expect(title.value).toBe('Edited title');
    expect(genre.checked).toBe(true);
    expect(author.value).toBe('Edited author');

    enter(title, 'Book');
    genre.click();
    enter(author, '');
    expect(fixture.componentInstance.canLeaveDraft()).toBe(true);
    expect(dialog.open).toBe(false);

    enter(title, 'Another title');
    root.querySelector<HTMLButtonElement>('.discovery-back')!.click();
    button(dialog, 'Discard').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('.catalog-form')).toBeNull();
    expect(query.value).toBe('Book');
    expect(fixture.componentInstance.canLeaveDraft()).toBe(true);
  });

  it('preserves a modified edit across query changes and releases its guard after saving', async () => {
    route.snapshot.routeConfig.path = 'catalog/:id/edit';
    route.snapshot.paramMap = convertToParamMap({ id: work.id });
    client.get.mockResolvedValue(work);
    client.update.mockResolvedValue(work);
    const fixture = TestBed.createComponent(Catalog);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const title = root.querySelector<HTMLInputElement>('.catalog-form input[required]')!;
    expect(fixture.componentInstance.canLeaveDraft()).toBe(true);
    enter(title, 'Edited book');

    queryParamMap.next(convertToParamMap({ page: '2' }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(client.get).toHaveBeenCalledTimes(1);
    const decision = fixture.componentInstance.canLeaveDraft();
    button(root, 'Continue editing').click();
    expect(await decision).toBe(false);
    expect(title.value).toBe('Edited book');

    button(root, 'Save').click();
    await fixture.whenStable();
    expect(client.update).toHaveBeenCalledWith(
      work.id,
      expect.objectContaining({ title: 'Edited book' }),
    );
    expect(fixture.componentInstance.canLeaveDraft()).toBe(true);
  });

  it('saves the verified provider cover without opening the cover menu', async () => {
    cover.prepareExternal.mockResolvedValue({ token: 'provider-cover', width: 200, height: 300 });
    cover.preview.mockResolvedValue('blob:provider-cover');
    native.confirmExternal.mockResolvedValue({ kind: 'saved', ...addedWork, cover_applied: true });
    const { fixture, root } = await openExternalReview();
    expect(cover.prepareExternal).toHaveBeenCalledOnce();
    expect(fixture.componentInstance.canLeaveDraft()).toBe(true);
    expect(root.querySelector('app-cover-editor img')?.getAttribute('src')).toBe(
      'blob:provider-cover',
    );
    enter(root.querySelector<HTMLSelectElement>('.catalog-form select')!, 'COMPLETE');
    button(root, 'Create').click();
    await fixture.whenStable();
    expect(native.confirmExternal).toHaveBeenCalledWith(
      expect.objectContaining({
        cover: { token: 'provider-cover', scope: 'shared' },
      }),
    );
  });

  it('can save once while the optional cover is still downloading', async () => {
    let finishCover!: (result: null) => void;
    cover.prepareExternal.mockReturnValue(new Promise((resolve) => (finishCover = resolve)));
    native.confirmExternal.mockResolvedValue({ kind: 'saved', ...addedWork });
    const { fixture, root } = await openExternalReview();
    expect(cover.prepareExternal).toHaveBeenCalledOnce();
    enter(root.querySelector<HTMLSelectElement>('.catalog-form select')!, 'COMPLETE');
    button(root, 'Create').click();
    button(root, 'Create').click();
    expect(native.confirmExternal).toHaveBeenCalledOnce();
    expect(native.confirmExternal.mock.calls[0][0]).not.toHaveProperty('cover');
    finishCover(null);
    await fixture.whenStable();
  });

  it('does not save a prepared provider cover after explicitly removing it', async () => {
    cover.prepareExternal.mockResolvedValue({ token: 'provider-cover', width: 200, height: 300 });
    cover.preview.mockResolvedValue('blob:provider-cover');
    native.confirmExternal.mockResolvedValue({ kind: 'saved', ...addedWork });
    const { fixture, root } = await openExternalReview();
    button(root, 'Change cover').click();
    fixture.detectChanges();
    button(root, 'Remove cover').click();
    fixture.detectChanges();
    expect(cover.discard).toHaveBeenCalledWith('provider-cover');
    enter(root.querySelector<HTMLSelectElement>('.catalog-form select')!, 'COMPLETE');
    button(root, 'Create').click();
    await fixture.whenStable();
    expect(native.confirmExternal).toHaveBeenCalledOnce();
    expect(native.confirmExternal.mock.calls[0][0]).not.toHaveProperty('cover');
  });

  it('lets a local file replace an automatic cover request that is still in flight', async () => {
    let finishCover!: (result: { token: string; width: number; height: number }) => void;
    cover.prepareExternal.mockReturnValue(new Promise((resolve) => (finishCover = resolve)));
    cover.prepare.mockResolvedValue({ token: 'local-cover', width: 200, height: 300 });
    cover.preview.mockResolvedValue('blob:local-cover');
    const { fixture, root } = await openExternalReview();
    button(root, 'Choose cover').click();
    fixture.detectChanges();
    button(root, 'Choose a file').click();
    expect(cover.prepare).toHaveBeenCalledOnce();
    finishCover({ token: 'late-provider-cover', width: 200, height: 300 });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(cover.discard).toHaveBeenCalledWith('late-provider-cover');
    expect(root.querySelector('app-cover-editor img')?.getAttribute('src')).toBe(
      'blob:local-cover',
    );
  });

  it('keeps the provider review, discovery results and staged cover when navigation is declined', async () => {
    const events = new Subject<NavigationStart>();
    vi.spyOn(TestBed.inject(Router), 'events', 'get').mockReturnValue(events);
    cover.prepare.mockResolvedValue({ token: 'cover-token', width: 200, height: 300 });
    let finishPreview!: (url: string) => void;
    cover.preview.mockReturnValue(new Promise((resolve) => (finishPreview = resolve)));
    native.confirmExternal.mockResolvedValue({ kind: 'saved', ...addedWork });
    const { fixture, root } = await openExternalReview();
    expect(fixture.componentInstance.canLeaveDraft()).toBe(true);
    const result = root.querySelector('.external-list button');
    expect(result).not.toBeNull();
    const personal = root.querySelector<HTMLInputElement>('input[name="cover-scope"]')!;
    personal.click();
    fixture.detectChanges();
    button(root, 'Choose cover').click();
    fixture.detectChanges();
    button(root, 'Choose a file').click();
    expect(fixture.componentInstance.canLeaveDraft()).toBe(false);
    expect(root.querySelector('dialog[open]')).toBeNull();
    finishPreview('blob:staged-cover');
    await fixture.whenStable();
    fixture.detectChanges();

    events.next(new NavigationStart(2, '/profiles'));
    const decision = fixture.componentInstance.canLeaveDraft();
    button(root, 'Continue editing').click();
    expect(await decision).toBe(false);
    fixture.detectChanges();
    expect(root.querySelector('.external-list button')).toBe(result);
    expect(cover.discard).not.toHaveBeenCalled();

    enter(root.querySelector<HTMLSelectElement>('.catalog-form select')!, 'COMPLETE');
    button(root, 'Create').click();
    await fixture.whenStable();
    expect(native.confirmExternal).toHaveBeenCalledWith(
      expect.objectContaining({
        reference,
        preview_token: 'original-token',
        destination: { kind: 'library', expected: profile },
        cover: { token: 'cover-token', scope: 'personal' },
      }),
    );
    expect(fixture.componentInstance.canLeaveDraft()).toBe(true);
  });

  it('reviews a TVmaze series directly and confirms editable facts with typed links', async () => {
    native.previewExternal.mockResolvedValue(seriesPreview);
    native.openExternalLink.mockResolvedValue(undefined);
    native.confirmExternal.mockResolvedValue({ ...addedWork, kind: 'saved' });
    const { fixture, root, result } = await findSeries();
    expect(root.textContent).toContain('via TVmaze');
    expect(root.textContent).toContain('TVmaze results');
    expect(result.textContent).toContain('2008');
    expect(result.textContent).not.toContain('AMC');
    expect(native.searchExternal).toHaveBeenCalledWith({
      provider: 'tvmaze',
      interface_language: 'en',
      media_type: 'SERIES',
      query: 'Breaking Bad',
    });
    result.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('.edition-panel')).toBeNull();
    expect(root.textContent).toContain('Review TVmaze title');
    expect(root.textContent).toContain('regular episodes aired at preview time');
    expect(native.previewExternal).toHaveBeenCalledWith({
      interface_language: 'en',
      media_type: 'SERIES',
      reference: showReference,
      edition_id: null,
      destination: { kind: 'library', expected: profile },
    });
    expect(root.querySelector<HTMLInputElement>('#field-episodes_count')?.value).toBe('62');
    expect(root.querySelector<HTMLInputElement>('#field-seasons_count')?.value).toBe('5');
    expect(root.textContent).toContain('CC BY-SA 4.0');
    button(root, 'View source').click();
    button(root, 'View license').click();
    await fixture.whenStable();
    expect(native.openExternalLink.mock.calls).toEqual([
      [{ reference: showReference, kind: 'source' }],
      [{ reference: showReference, kind: 'license' }],
    ]);

    expect(root.querySelector('#field-network')).toBeNull();
    enter(root.querySelector<HTMLInputElement>('#field-episodes_count')!, '61');
    button(root, 'Create').click();
    await fixture.whenStable();
    expect(native.confirmExternal).toHaveBeenCalledWith(
      expect.objectContaining({
        media_type: 'SERIES',
        edition_id: null,
        reference: showReference,
        input: {
          ...seriesPreview.offered,
          description: null,
          details: {
            ...seriesPreview.offered.details,
            episodes_count: 61,
            creators: [],
            episode_duration: null,
          },
        },
      }),
    );
  });

  it('keeps the series draft when renewed TVmaze data omits aired counts', async () => {
    const sparsePreview: ExternalPreview = {
      ...seriesPreview,
      revision: 'series-renewed',
      offered: {
        ...seriesPreview.offered,
        end_date: null,
        details: {
          media_type: 'SERIES',

          seasons_count: null,
          episodes_count: null,
        },
      },
    };
    native.previewExternal.mockResolvedValue(seriesPreview);
    native.confirmExternal.mockResolvedValue({
      kind: 'reconfirm',
      reason: 'provider_changed',
      preview: sparsePreview,
    } satisfies ExternalConfirmationResult);
    const { fixture, root, result } = await findSeries();
    result.click();
    await fixture.whenStable();
    fixture.detectChanges();
    const episodes = root.querySelector<HTMLInputElement>('#field-episodes_count')!;
    enter(episodes, '61');
    button(root, 'Create').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.textContent).toContain('TVmaze result updated');
    expect(root.textContent).toMatch(/Previously\s*62/);
    expect(root.textContent).toMatch(/Now\s*Not provided/);
    expect(root.textContent).toContain('Aired season and episode counts are unavailable');
    expect(episodes.value).toBe('61');
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
  });

  it('ignores a TVmaze preview after switching the media type', async () => {
    let resolve!: (preview: ExternalPreview) => void;
    native.previewExternal.mockImplementation(
      () => new Promise<ExternalPreview>((done) => (resolve = done)),
    );
    const { fixture, root, result } = await findSeries();
    result.click();
    root.querySelector<HTMLInputElement>('input[value="BOOK"]')!.click();
    resolve(seriesPreview);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.textContent).toContain('via Open Library');
    expect(root.textContent).not.toContain('Review TVmaze');
    expect(root.querySelector('.external-list')).toBeNull();
  });

  it('offers Wikidata for films while keeping manual creation immediately accessible', async () => {
    const { fixture, root, query } = await showDiscovery();
    root.querySelector<HTMLInputElement>('input[value="FILM"]')!.click();
    enter(query, 'Unlisted film');
    fixture.detectChanges();
    expect(button(root, 'Search online')).toBeDefined();
    expect(root.textContent).toContain('via Wikidata');
    openManual(root);
    fixture.detectChanges();
    client.createAndAdd.mockResolvedValue(addedWork);
    expect(root.querySelector<HTMLInputElement>('.catalog-form input[required]')?.value).toBe(
      'Unlisted film',
    );
    button(root, 'Create').click();
    await fixture.whenStable();
    expect(client.createAndAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Unlisted film',
        details: expect.objectContaining({ media_type: 'FILM' }),
      }),
      profile,
    );
    expect(native.searchExternal).not.toHaveBeenCalled();
  });

  it('finds local catalog items independently of a provider outage and adds them from the library', async () => {
    client.list.mockResolvedValue({ items: [work], total: 1 });
    native.searchExternal.mockRejectedValue({
      code: 'external_network',
      category: 'rate_limited',
      retry_after_ms: 2001,
    });
    client.add.mockResolvedValue(addedWork);
    const { fixture, root, query } = await showDiscovery();
    enter(query, 'Book');
    fixture.detectChanges();
    expect(native.searchExternal).not.toHaveBeenCalled();
    button(root, 'Search online').click();
    await vi.waitFor(() =>
      expect(client.list).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Book', media_type: 'BOOK' }),
      ),
    );
    fixture.detectChanges();
    expect(root.textContent).toContain('Try again in 3 seconds.');
    expect(root.querySelector('.result-content')?.getAttribute('href')).toBe('/catalog/book-id');
    root.querySelector<HTMLButtonElement>('[aria-label="Add Book to my library"]')!.click();
    await fixture.whenStable();
    expect(client.add).toHaveBeenCalledWith('book-id', profile);
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
      ['/library', 'book-id'],
      expect.objectContaining({ info: 'library:reused' }),
    );
  });

  it('distinguishes partial Wikidata results from an empty search and a provider failure', async () => {
    const film = {
      ...candidate,
      reference: { provider: 'wikidata', namespace: 'item', external_id: 'Q475693' },
      title: 'Oldboy',
      authors: ['Park Chan-wook'],
      first_publish_year: 2003,
      suggested_edition: null,
    } satisfies ExternalSearchCandidate;
    native.searchExternal
      .mockResolvedValueOnce({ candidates: [film], partial: true })
      .mockResolvedValueOnce({ candidates: [], partial: false })
      .mockRejectedValueOnce({ code: 'external_network', category: 'unavailable' });
    const { fixture, root, query } = await showDiscovery();
    root.querySelector<HTMLInputElement>('input[value="FILM"]')!.click();
    enter(query, 'Oldboy');
    const search = async () => {
      fixture.detectChanges();
      button(root, 'Search online').click();
      await fixture.whenStable();
      fixture.detectChanges();
    };

    await search();
    expect(root.querySelector('.external-list')?.textContent).toContain('2003 · Park Chan-wook');
    const external = root.querySelector('[aria-labelledby=external-results-heading]')!;
    expect(external.querySelectorAll('[role=status],[role=alert]')).toHaveLength(1);
    expect(external.querySelector('[role=status]')?.textContent).toContain(
      'Some results could not be retrieved.',
    );
    expect(root.textContent).not.toContain('No results found in Wikidata.');
    await search();
    expect(root.querySelector('.external-list')).toBeNull();
    expect(root.textContent).toContain('No results found in Wikidata.');
    expect(root.textContent).not.toContain('Some results could not be retrieved.');
    await search();
    expect(
      root.querySelector('[aria-labelledby="external-results-heading"] [role="alert"]')
        ?.textContent,
    ).toContain('Wikidata is temporarily unavailable.');
    expect(root.textContent).not.toContain('No results found in Wikidata.');
  });

  it('drops external results after changing the query or the active profile generation', async () => {
    let resolve!: (results: ExternalSearchResult) => void;
    native.searchExternal.mockImplementation(
      () =>
        new Promise<ExternalSearchResult>((done) => {
          resolve = done;
        }),
    );
    const { fixture, root, query } = await showDiscovery();
    enter(query, 'Original');
    fixture.detectChanges();
    button(root, 'Search online').click();
    enter(query, 'Changed');
    enter(query, 'Original');
    fixture.detectChanges();
    expect(button(root, 'Search online').disabled).toBe(true);
    expect(root.textContent).toContain('Searching Open Library…');
    resolve({ candidates: [candidate], partial: false });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('.external-list')).toBeNull();
    expect(button(root, 'Search online').disabled).toBe(false);
    button(root, 'Search online').click();
    activeContext.set({ profile_id: 'other', generation: '2' });
    activeContext.set({ ...profile, generation: '3' });
    resolve({ candidates: [candidate], partial: false });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('.external-list')).toBeNull();
  });

  it('keeps previous online results selectable through a repeated search and a cooldown', async () => {
    let reject!: (error: unknown) => void;
    native.searchExternal
      .mockResolvedValueOnce({ candidates: [candidate], partial: false })
      .mockImplementationOnce(
        () =>
          new Promise<ExternalSearchResult>((_, fail) => {
            reject = fail;
          }),
      )
      .mockResolvedValueOnce({ candidates: [], partial: false });
    const { fixture, root, query } = await showDiscovery();
    enter(query, candidate.title);
    fixture.detectChanges();
    const submit = button(root, 'Search online');
    submit.click();
    await fixture.whenStable();
    fixture.detectChanges();

    enter(query, ` ${candidate.title} `);
    submit.click();
    submit.click();
    fixture.detectChanges();
    expect(native.searchExternal).toHaveBeenCalledTimes(2);
    expect(root.textContent).toContain('Searching Open Library…');
    const previous = root.querySelector<HTMLButtonElement>('.external-list .result-content')!;
    expect(previous.disabled).toBe(false);
    previous.click();
    fixture.detectChanges();
    expect(button(root, 'Preview title')).toBeDefined();

    reject({ code: 'external_network', category: 'rate_limited', retry_after_ms: 28_000 });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.textContent).toContain('Try again in 28 seconds.');
    expect(
      root.querySelector('[aria-labelledby=external-results-heading] [role=alert]')?.textContent,
    ).toContain('Previous results are still available.');
    expect(root.querySelector('.external-list .result-content')).toBe(previous);

    submit.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('.external-list')).toBeNull();
    expect(root.textContent).toContain('No results found in Open Library.');
  });

  it('does not navigate on a local addition completed after a new navigation starts', async () => {
    const router = TestBed.inject(Router);
    const events = new Subject<NavigationStart>();
    vi.spyOn(router, 'events', 'get').mockReturnValue(events);
    client.list.mockResolvedValue({ items: [work], total: 1 });
    let finish!: (result: typeof addedWork) => void;
    client.add.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const { fixture, root, query } = await showDiscovery();
    enter(query, 'Book');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[aria-label="Add Book to my library"]')).not.toBeNull();
    });
    root.querySelector<HTMLButtonElement>('[aria-label="Add Book to my library"]')!.click();
    events.next(new NavigationStart(2, '/catalog'));
    finish(addedWork);
    await fixture.whenStable();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(root.querySelector('#write-result')?.textContent?.trim()).toBe(
      'Existing title added to your library.',
    );
    expect(root.querySelector('[aria-label="Add Book to my library"]')).toBeNull();
    button(root, 'Open details').click();
    expect(router.navigate).toHaveBeenCalledOnce();
    expect(client.add).toHaveBeenCalledOnce();
  });

  const candidateResolution: ExternalPreview['resolution'] = {
    target: null,
    candidates: [{ ...localTarget, original_title: null }],
    new_references: [reference],
  };

  it('keeps verified previews separate from manual creation', async () => {
    const { root } = await openExternalReview('catalog/new');
    const form = root.querySelector('form')!;
    expect(form.textContent).not.toContain('Continue manually');
    expect(form.textContent).not.toContain('Confirm destination');
    expect(button(root, 'Create')).toBeDefined();
    expect(client.create).not.toHaveBeenCalled();
  });

  it('obtains a bound external review before explicitly reusing an existing title', async () => {
    native.previewExternal.mockResolvedValue({
      ...externalPreview,
      resolution: candidateResolution,
    });
    native.confirmExternal
      .mockResolvedValueOnce({
        kind: 'reconfirm',
        reason: 'local_resolution_changed',
        preview: { ...externalPreview, revision: 'bound', resolution: candidateResolution },
      })
      .mockResolvedValueOnce({ kind: 'saved', ...addedWork });
    const { fixture, root } = await openExternalReview('catalog/new');
    button(root, 'Create').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.textContent).toContain('Matching titles');
    expect(native.confirmExternal.mock.calls[0][0]).not.toHaveProperty('decision');
    button(root, 'Use existing title').click();
    await fixture.whenStable();
    expect(native.confirmExternal).toHaveBeenLastCalledWith(
      expect.objectContaining({
        revision: 'bound',
        decision: { kind: 'reuse', id: localTarget.id },
      }),
    );
    expect(native.confirmExternal.mock.calls[1][0]).not.toHaveProperty('cover');
  });

  it('keeps the edited draft and requires a distinct creation decision for a renewed preview', async () => {
    native.confirmExternal
      .mockResolvedValueOnce({
        kind: 'reconfirm',
        reason: 'local_resolution_changed',
        preview: { ...externalPreview, revision: 'renewed', resolution: candidateResolution },
      })
      .mockResolvedValueOnce({ kind: 'saved', ...addedWork, outcome: 'created' });
    const { fixture, root } = await openExternalReview();
    button(root, 'Create').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.textContent).toContain('Matching titles');
    expect(root.querySelector('.catalog-form button[type="submit"]')).toBeNull();
    expect(native.confirmExternal).toHaveBeenCalledTimes(1);
    button(root, 'Create a distinct title').click();
    await fixture.whenStable();
    expect(native.confirmExternal).toHaveBeenLastCalledWith(
      expect.objectContaining({
        revision: 'renewed',
        decision: { kind: 'save_distinct' },
      }),
    );
  });

  it('previews a suggested edition and keeps edits across renewed catalog confirmation', async () => {
    native.previewExternal.mockResolvedValue({ ...externalPreview, edition_id: 'OL2M' });
    const renewal: ExternalConfirmationResult = {
      kind: 'reconfirm',
      reason: 'local_resolution_changed',
      preview: {
        ...externalPreview,
        edition_id: 'OL2M',
        revision: 'renewed',
        resolution: {
          candidates: [],
          target: { ...localTarget, title: 'Existing Book' },
          new_references: [reference],
        },
      },
    };
    native.confirmExternal.mockResolvedValueOnce(renewal).mockResolvedValueOnce({
      kind: 'saved',
      media: work,
      outcome: 'reused',
      cover_applied: false,
    });
    const { fixture, root } = await openExternalReview('catalog/new', 'OL2M');
    expect(native.previewExternal).toHaveBeenCalledWith({
      interface_language: 'en',
      media_type: 'BOOK',
      reference,
      edition_id: 'OL2M',
      destination: { kind: 'library', expected: profile },
    });
    native.rebindExternalPreview.mockResolvedValue({ ...externalPreview, edition_id: 'OL2M' });
    root.querySelector<HTMLInputElement>('.preview-library-option input')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(native.rebindExternalPreview).toHaveBeenCalledWith(
      expect.objectContaining({ destination: { kind: 'catalog' } }),
    );
    expect(native.confirmExternal).not.toHaveBeenCalled();
    expect(root.querySelector<HTMLInputElement>('.catalog-form input[maxlength="10"]')?.value).toBe(
      '',
    );
    const title = root.querySelector<HTMLInputElement>('.catalog-form input[required]')!;
    enter(title, 'My edited title');
    enter(root.querySelector<HTMLSelectElement>('.catalog-form select')!, 'COMPLETE');
    button(root, 'Create').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.textContent).toContain('Use Existing Book');
    expect(root.textContent).toContain('Previously Create a title in the catalog');
    expect(root.textContent).toContain('Your edits have been kept.');
    expect(root.querySelector<HTMLInputElement>('.catalog-form input[required]')?.value).toBe(
      'My edited title',
    );
    expect(root.querySelector('.catalog-form select')).toBeNull();
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    button(root, 'Confirm').click();
    await fixture.whenStable();
    expect(native.confirmExternal).toHaveBeenLastCalledWith(
      expect.objectContaining({
        revision: 'renewed',
        expected_media_id: 'book-id',
        input: expect.objectContaining({
          title: 'My edited title',
          release_state: 'COMPLETE',
          release_date: null,
        }),
      }),
    );
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
      ['/catalog', 'book-id'],
      expect.objectContaining({ info: 'catalog:reused' }),
    );
  });

  it('reuses a local book with an optional personal cover and preserves the draft if creation is required', async () => {
    const localPreview: ExternalPreview = {
      ...externalPreview,
      resolution: {
        candidates: [],
        target: { ...localTarget, title: 'Local catalog title' },
        new_references: [reference],
      },
    };
    native.previewExternal.mockResolvedValue(localPreview);
    native.confirmExternal
      .mockResolvedValueOnce({
        kind: 'reconfirm',
        reason: 'provider_changed',
        preview: {
          ...externalPreview,
          revision: 'renewed',
          offered: {
            ...externalPreview.offered,
            details: { ...bookDetails, authors: ['Updated author'] },
          },
        },
      })
      .mockResolvedValueOnce({
        kind: 'saved',
        media: work,
        outcome: 'created',
        cover_applied: true,
      });
    cover.prepare.mockResolvedValue({ token: 'personal-token', width: 200, height: 300 });
    cover.preview.mockResolvedValue('blob:personal-cover');
    const { fixture, root } = await openExternalReview();
    const form = root.querySelector('.catalog-form')!;
    expect(form.textContent).toContain('Local catalog title');
    expect(form.textContent).toContain('Add to library');
    expect(form.textContent).toContain('Title OL1W');
    expect(form.textContent).toContain('Personal cover (optional)');
    expect(form.querySelector('#specific-heading')).toBeNull();
    expect(form.querySelector('[name="cover-scope"]')).toBeNull();
    const original = [...form.querySelectorAll('details')].find(
      (details) =>
        details.querySelector('summary')?.textContent?.trim() === 'Open Library source values',
    );
    expect(original?.open).toBe(false);
    const matching = [...form.querySelectorAll('details')].find(
      (details) =>
        details.querySelector('summary')?.textContent?.trim() === 'Edit matching details',
    )!;
    matching.open = true;
    expect(matching.querySelector<HTMLInputElement>('input[required]')?.value).toBe('Book');
    const matchingInput = matching.querySelector<HTMLInputElement>('input[required]')!;
    enter(matchingInput, '');
    matching.open = false;
    button(root, 'Confirm').click();
    fixture.detectChanges();
    expect(matching.open).toBe(true);
    expect(document.activeElement).toBe(matchingInput);
    expect(matchingInput.getAttribute('aria-describedby')).toBe('error-title');
    expect(native.confirmExternal).not.toHaveBeenCalled();
    enter(matchingInput, 'Book');
    fixture.detectChanges();
    enter(matching.querySelector<HTMLInputElement>('input[maxlength="10"]')!, '2000-01-01');
    button(root, 'Choose cover').click();
    fixture.detectChanges();
    button(root, 'Choose a file').click();
    await fixture.whenStable();
    fixture.detectChanges();
    button(root, 'Confirm').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(native.confirmExternal).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        expected_media_id: 'book-id',
        destination: { kind: 'library', expected: profile },
        input: expect.objectContaining({
          title: 'Book',
          release_date: { precision: 'day', year: 2000, month: 1, day: 1 },
        }),
        cover: { token: 'personal-token', scope: 'personal' },
      }),
    );
    expect(form.textContent).toContain('Open Library result updated');
    expect(form.textContent).toContain('Previously Book Author');
    expect(form.textContent).toContain('Now Updated author');
    expect(form.textContent).toContain('Now Create a title in the catalog');
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    expect(form.querySelector<HTMLSelectElement>('select')?.value).toBe('');
    button(root, 'Create').click();
    await fixture.whenStable();
    expect(native.confirmExternal).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        expected_media_id: null,
        revision: 'renewed',
        input: expect.objectContaining({
          release_state: null,
          release_date: { precision: 'day', year: 2000, month: 1, day: 1 },
          details: expect.objectContaining({ authors: ['Book Author'] }),
        }),
        cover: { token: 'personal-token', scope: 'personal' },
      }),
    );
  });

  it('suspends compact reuse and its cover option after the active profile changes', async () => {
    native.previewExternal.mockResolvedValue({
      ...externalPreview,
      resolution: {
        candidates: [],
        target: { ...localTarget, title: 'Local catalog title' },
        new_references: [reference],
      },
    });
    const { fixture, root } = await openExternalReview();
    activeContext.set({ profile_id: 'other', generation: '2' });
    fixture.detectChanges();
    expect(button(root, 'Confirm').disabled).toBe(true);
    expect(button(root, 'Choose cover').disabled).toBe(true);
    expect(native.confirmExternal).not.toHaveBeenCalled();
  });

  it('keeps edits and the staged cover while refreshing an unavailable preview', async () => {
    native.previewExternal
      .mockResolvedValueOnce(externalPreview)
      .mockRejectedValueOnce({ code: 'external_network', category: 'connection_failed' })
      .mockResolvedValueOnce({
        ...externalPreview,
        preview_token: 'replacement-token',
        revision: 'updated-source',
        offered: { ...externalPreview.offered, title: 'Updated provider title' },
      });
    native.confirmExternal
      .mockRejectedValueOnce({ code: 'external_preview_unavailable' })
      .mockResolvedValueOnce({ kind: 'saved', ...addedWork });
    cover.prepare.mockResolvedValue({ token: 'shared-token', width: 200, height: 300 });
    cover.preview.mockResolvedValue('blob:shared-cover');
    const { fixture, root } = await openExternalReview();
    const form = root.querySelector('.catalog-form')!;
    const title = form.querySelector<HTMLInputElement>('input[required]')!;
    enter(title, 'My edited title');
    enter(form.querySelector<HTMLSelectElement>('select')!, 'COMPLETE');
    [...form.querySelectorAll<HTMLInputElement>('[name="cover-scope"]')][1].click();
    button(root, 'Choose cover').click();
    fixture.detectChanges();
    button(root, 'Choose a file').click();
    await fixture.whenStable();
    fixture.detectChanges();

    button(root, 'Create').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.textContent).toContain('This preview is no longer available.');
    expect(native.previewExternal).toHaveBeenCalledTimes(1);
    expect(native.confirmExternal).toHaveBeenCalledWith(
      expect.objectContaining({ preview_token: 'original-token' }),
    );

    button(root, 'Refresh preview').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.textContent).toContain('Could not connect to Open Library');
    expect(title.value).toBe('My edited title');
    button(root, 'Refresh preview').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.textContent).toContain('Updated provider title');
    expect(title.value).toBe('My edited title');
    expect(native.confirmExternal).toHaveBeenCalledTimes(1);
    expect(cover.discard).not.toHaveBeenCalled();

    button(root, 'Create').click();
    await fixture.whenStable();
    expect(native.confirmExternal).toHaveBeenLastCalledWith(
      expect.objectContaining({
        preview_token: 'replacement-token',
        cover: { token: 'shared-token', scope: 'shared' },
        input: expect.objectContaining({ title: 'My edited title', release_state: 'COMPLETE' }),
      }),
    );
  });

  it('keeps a staged shared cover out of a renewed reuse request', async () => {
    native.confirmExternal
      .mockResolvedValueOnce({
        kind: 'reconfirm',
        reason: 'local_resolution_changed',
        preview: {
          ...externalPreview,
          resolution: {
            candidates: [],
            target: localTarget,
            new_references: [],
          },
        },
      })
      .mockResolvedValueOnce({ kind: 'saved', ...addedWork });
    cover.prepare.mockResolvedValue({ token: 'shared-token', width: 200, height: 300 });
    cover.preview.mockResolvedValue('blob:shared-cover');
    const { fixture, root } = await openExternalReview();
    const form = root.querySelector('.catalog-form')!;
    enter(form.querySelector<HTMLSelectElement>('select')!, 'COMPLETE');
    [...form.querySelectorAll<HTMLInputElement>('[name="cover-scope"]')][1].click();
    button(root, 'Choose cover').click();
    fixture.detectChanges();
    button(root, 'Choose a file').click();
    await fixture.whenStable();
    fixture.detectChanges();
    button(root, 'Create').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(native.confirmExternal).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ cover: { token: 'shared-token', scope: 'shared' } }),
    );
    expect(form.textContent).toContain(
      'The selected shared cover is available for a new catalog title.',
    );
    expect(cover.discard).not.toHaveBeenCalled();
    button(root, 'Confirm').click();
    await fixture.whenStable();
    expect(native.confirmExternal.mock.calls[1][0]).not.toHaveProperty('cover');
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
      ['/library', work.id],
      expect.objectContaining({ info: 'library:reused:cover-ignored' }),
    );
  });

  it('reads source changes and matching references independently of the provider in work details', async () => {
    route.snapshot.routeConfig.path = 'catalog/:id';
    route.snapshot.paramMap = convertToParamMap({ id: work.id });
    client.get.mockResolvedValue(work);
    const [source] = externalPreview.sources;
    native.listExternalSources.mockResolvedValue([
      { ...source, attributions: [{ ...source.attributions[0], modified: true }] },
      {
        reference: { ...reference, external_id: 'OL5M', namespace: 'edition' },
        canonical_url: 'https://openlibrary.org/books/OL5M',
        verified_at: null,
        attributions: [],
      },
    ]);
    const fixture = TestBed.createComponent(WorkDetail);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.textContent).toContain('Edited in Vault');
    });
    expect(root.textContent).toContain('Vault factual metadata policy');
    expect(root.textContent).toContain('Identification reference');
    expect(native.searchExternal).not.toHaveBeenCalled();
  });
});
