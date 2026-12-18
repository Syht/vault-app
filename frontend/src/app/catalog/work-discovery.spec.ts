import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { I18n } from '../i18n/i18n';
import type { ExternalSearchCandidate, ExternalSearchResult } from '../native/generated/contracts';
import { NativeClient } from '../native/native-client';
import { CatalogClient } from './catalog-client';
import { WorkDiscovery } from './work-discovery';

describe('discovery language changes', () => {
  let savedLanguage: string | null;
  beforeEach(() => {
    savedLanguage = localStorage.getItem('vault.language');
    localStorage.setItem('vault.language', 'en');
  });
  afterEach(() => {
    if (savedLanguage === null) localStorage.removeItem('vault.language');
    else localStorage.setItem('vault.language', savedLanguage);
  });

  it('keeps the query and an in-flight search while translating feedback', async () => {
    let reject!: (error: unknown) => void;
    const request = new Promise<ExternalSearchResult>((_resolve, fail) => (reject = fail));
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
      activeContext: signal(null),
      searchExternal: vi.fn().mockReturnValue(request),
    };
    const list = vi.fn().mockResolvedValue({ items: [], total: 0 });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: NativeClient, useValue: native },
        { provide: CatalogClient, useValue: { list } },
      ],
    });
    const fixture = TestBed.createComponent(WorkDiscovery);
    fixture.componentRef.setInput('library', false);
    fixture.componentRef.setInput('types', ['BOOK']);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    expect(view.querySelector('#discovery-provider')?.textContent).toContain('Open Library');
    expect(view.querySelector('button[type=submit]')?.getAttribute('aria-describedby')).toBe(
      'discovery-provider',
    );
    const query = view.querySelector<HTMLInputElement>('#discovery-title')!;
    query.value = 'Le titre choisi';
    query.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    view.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    fixture.detectChanges();
    expect(view.textContent).toContain('Searching Open Library…');

    const i18n = TestBed.inject(I18n);
    i18n.setLanguage('fr');
    fixture.detectChanges();
    expect(view.textContent).toContain('Recherche dans Open Library…');
    expect(view.querySelector('#external-results-heading')?.textContent).toContain(
      'Résultats — Open Library',
    );
    expect(query.value).toBe('Le titre choisi');
    expect(native.searchExternal).toHaveBeenCalledExactlyOnceWith({
      provider: 'open_library',
      interface_language: 'en',
      media_type: 'BOOK',
      query: 'Le titre choisi',
    });

    reject({ code: 'external_network', category: 'rate_limited', retry_after_ms: 1100 });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(view.querySelector('[role=alert]')?.textContent).toContain('dans 2 secondes');

    i18n.setLanguage('en');
    fixture.detectChanges();
    expect(view.querySelector('[role=alert]')?.textContent).toContain('Try again in 2 seconds');
    expect(native.searchExternal).toHaveBeenCalledTimes(1);
  });

  it('preserves selected results, drafted edition and untranslated provider content', async () => {
    const candidate: ExternalSearchCandidate = {
      reference: { provider: 'open_library', namespace: 'work', external_id: 'OL1W' },
      title: 'The original title',
      authors: ['Ada', 'Lou'],
      first_publish_year: 1985,
      suggested_edition: null,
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
      activeContext: signal(null),
      searchExternal: vi.fn().mockResolvedValue({ candidates: [candidate], partial: false }),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: NativeClient, useValue: native },
        {
          provide: CatalogClient,
          useValue: { list: vi.fn().mockResolvedValue({ items: [], total: 0 }) },
        },
      ],
    });
    const fixture = TestBed.createComponent(WorkDiscovery);
    fixture.componentRef.setInput('library', false);
    fixture.componentRef.setInput('types', ['BOOK']);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    const query = view.querySelector<HTMLInputElement>('#discovery-title')!;
    query.value = 'The original title';
    query.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    view.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    view.querySelector<HTMLButtonElement>('.external-list button')!.click();
    fixture.detectChanges();
    const edition = view.querySelector<HTMLInputElement>('.edition-panel input')!;
    edition.value = 'OL10M';
    edition.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    TestBed.inject(I18n).setLanguage('fr');
    fixture.detectChanges();

    expect(view.querySelector('.edition-panel h3')?.textContent).toContain(
      'Prévisualiser The original title',
    );
    expect(view.querySelector('.edition-panel input')).toBe(edition);
    expect(edition.value).toBe('OL10M');
    expect(view.querySelector('.external-list button')?.textContent).toContain('Ada et Lou');
    expect(native.searchExternal).toHaveBeenCalledTimes(1);
  });

  it('discards the continuation when the preferred provider changes', async () => {
    const revision = signal(0);
    const native = {
      discoveryPreferencesRevision: revision,
      listProviderCapabilities: () =>
        Promise.resolve([
          {
            media_type: 'BOOK',
            default_provider: revision() === 0 ? 'open_library' : 'bnf',
            available_providers: ['open_library', 'bnf'],
          },
        ]),
      activeContext: signal(null),
      searchExternal: vi.fn().mockResolvedValue({
        candidates: [],
        next_page: 2,
        partial: false,
      }),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: NativeClient, useValue: native },
        {
          provide: CatalogClient,
          useValue: { list: () => Promise.resolve({ items: [], total: 0 }) },
        },
      ],
    });
    const fixture = TestBed.createComponent(WorkDiscovery);
    fixture.componentRef.setInput('library', false);
    fixture.componentRef.setInput('types', ['BOOK']);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    const query = view.querySelector<HTMLInputElement>('#discovery-title')!;
    query.value = 'Dune';
    query.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    view.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(view.textContent).toContain('Load more results');

    revision.set(1);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(view.textContent).not.toContain('Load more results');
    expect(query.value).toBe('Dune');

    view.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    await fixture.whenStable();
    expect(native.searchExternal).toHaveBeenLastCalledWith({
      interface_language: 'en',
      media_type: 'BOOK',
      provider: 'bnf',
      query: 'Dune',
    });
  });
});
