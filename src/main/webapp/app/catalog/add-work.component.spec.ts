import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';

import { fontAwesomeIcons } from 'app/config/font-awesome-icons';
import { Account } from 'app/core/auth/account.model';
import { AccountService } from 'app/core/auth/account.service';
import AddWorkComponent from './add-work.component';
import { ExternalCandidate, ExternalPreview, ExternalRights, WorkType } from './external-media.service';

describe('AddWorkComponent', () => {
  const endpoint = 'api/external-media';
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==';
  const candidate: ExternalCandidate = {
    title: 'The Signal',
    reference: { provider: 'open-library', namespace: 'work', externalId: 'OL123W', granularity: 'WORK' },
    suggestedEdition: { id: 'OL456M', title: 'Illustrated edition', language: 'eng' },
  };
  const rights: ExternalRights = {
    attribution: 'Open Library',
    license: 'LicenseRef-OpenLibrary-Factual-Metadata',
    sourceUrl: 'https://openlibrary.org/works/OL123W',
  };
  let http: HttpTestingController;
  let account: AccountService;
  let harness: RouterTestingHarness;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([{ path: 'catalog/new', component: AddWorkComponent }])],
    });
    TestBed.inject(FaIconLibrary).addIcons(...fontAwesomeIcons);
    http = TestBed.inject(HttpTestingController);
    account = TestBed.inject(AccountService);
    signIn('reader');
  });

  afterEach(() => http.verify());

  function signIn(login: string): void {
    account.authenticate(new Account(true, ['ROLE_USER'], login + '@example.test', null, 'en', null, login, null));
  }

  async function open(
    mediaType: WorkType = 'book',
    provider = 'open-library',
    status: 'READY' | 'DISABLED' | 'MISCONFIGURED' = 'READY',
  ): Promise<void> {
    harness = await RouterTestingHarness.create('/catalog/new');
    http.expectOne({ method: 'GET', url: endpoint + '/providers' }).flush([{ mediaType, provider, label: rights.attribution, status }]);
    setField('add-media-type', mediaType);
    setField('add-title', candidate.title);
  }

  function field(id: string): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement {
    const control = harness.routeNativeElement?.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('#' + id);
    if (!control) throw new Error('Missing control ' + id);
    return control;
  }

  function setField(id: string, value: string): void {
    const control = field(id);
    control.value =
      control instanceof HTMLSelectElement
        ? (Array.from(control.options).find(option => option.textContent?.trim() === value)?.value ?? value)
        : value;
    control.dispatchEvent(new Event(control instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    harness.detectChanges();
  }

  function click(label: string): void {
    const button = Array.from(harness.routeNativeElement?.querySelectorAll('button') ?? []).find(
      element => element.getAttribute('aria-label') === label || element.textContent?.trim() === label,
    );
    if (!button) throw new Error('Missing button ' + label);
    button.click();
    harness.detectChanges();
  }

  function request(path: string): TestRequest {
    return http.expectOne(req => req.method === 'GET' && req.url === endpoint + '/' + path);
  }

  function text(): string | null | undefined {
    return harness.routeNativeElement?.textContent;
  }

  function preview(
    mediaType: WorkType,
    fields: Record<string, unknown>,
    revision = 'original',
  ): Omit<ExternalPreview, 'mediaType'> & { mediaType: string } {
    return { reference: candidate.reference, mediaType: mediaType.toUpperCase(), fields, factsRights: rights, releaseYear: 2003, revision };
  }

  it('only searches online after an explicit action and keeps local search and manual creation available', async () => {
    await open();
    click('Search local catalog');
    const local = http.expectOne(req => req.url === 'api/catalog');
    expect(local.request.params.get('mediaType')).toBe('BOOK');
    local.flush([]);
    harness.detectChanges();
    expect(text()).toContain('No local results');
    click('Online search');
    http.expectNone(req => req.url === endpoint + '/search');
    click('Search online');
    const search = request('search');
    expect(search.request.params.get('query')).toBe('The Signal');
    search.flush([]);
    harness.detectChanges();
    expect(text()).toContain('No online results');
    expect(text()).toContain('original title');
    click('Create manually');
    expect(field('work-title').value).toBe('The Signal');
    expect(text()).toContain('Create a work manually');
  });

  it('adds a local catalog match and updates its membership without searching online', async () => {
    await open();
    const media = { id: 21, mediaType: 'book', title: candidate.title, inLibrary: false };
    click('Search local catalog');
    http.expectOne(req => req.method === 'GET' && req.url === 'api/catalog').flush([media]);
    harness.detectChanges();

    click('Add to my library');
    http.expectOne({ method: 'PUT', url: 'api/library/entries/21' }).flush({ media: { ...media, inLibrary: true } });
    harness.detectChanges();
    expect(text()).toContain('In your library');
    http.expectNone(req => req.url === endpoint + '/search');
  });

  it.each([
    ['DISABLED', 'Online search is disabled'],
    ['MISCONFIGURED', 'provider configuration is incomplete'],
  ] as const)('distinguishes %s and keeps manual creation available', async (status, message) => {
    await open('book', 'open-library', status);
    click('Online search');
    expect(text()).toContain(message);
    http.expectNone(req => req.url === endpoint + '/search');
    click('Create manually');
    expect(field('work-title').value).toBe(candidate.title);
  });

  it.each([
    [429, 'rate_limited', 'reached its request limit'],
    [502, 'invalid_response', 'returned an invalid response'],
    [502, 'communication', 'communicate with the provider'],
    [503, 'unavailable', 'temporarily unavailable'],
  ])('distinguishes provider error %s %s from empty results', async (status, key, message) => {
    await open();
    click('Online search');
    click('Search online');
    request('search').flush({ message: 'error.externalMedia.' + key }, { status, statusText: 'Provider error' });
    harness.detectChanges();
    expect(text()).toContain(message);
    expect(text()).not.toContain('No online results');
  });

  it('cancels obsolete searches after a title edit and previews after a session change', async () => {
    await open();
    click('Online search');
    click('Search online');
    const old = request('search');
    setField('add-title', 'New title');
    expect(old.cancelled).toBe(true);
    click('Search online');
    request('search').flush([candidate]);
    harness.detectChanges();
    click('Select The Signal');
    click('Preview metadata');
    const oldPreview = request('preview');
    account.authenticate(null);
    signIn('another-reader');
    http.expectOne(endpoint + '/providers').flush([]);
    harness.detectChanges();
    expect(oldPreview.cancelled).toBe(true);
    expect(field('add-title').value).toBe('');
    expect(text()).not.toContain('Preview and import');
  });

  it('keeps the import editable after a business conflict without asking for a preview refresh', async () => {
    await open();
    click('Online search');
    click('Search online');
    searchResults(candidate);
    click('Select The Signal');
    click('Preview metadata');
    request('preview').flush(preview('book', { title: candidate.title, releaseState: 'COMPLETE' }));
    harness.detectChanges();
    click('Add to my library');
    http
      .expectOne({ method: 'POST', url: endpoint + '/import' })
      .flush({ message: 'error.catalog.duplicate' }, { status: 409, statusText: 'Conflict' });
    harness.detectChanges();
    expect(text()).toContain('conflicts with existing data');
    expect(text()).not.toContain('Refresh preview');
    expect(field('work-title').value).toBe(candidate.title);
  });

  it.each([
    ['anime', 'studio'],
    ['manga', 'mangaka'],
    ['book', 'author'],
    ['comics', 'scenarist'],
    ['film', 'director'],
    ['series', 'showrunner'],
  ] as const)('prefills the %s editor while leaving missing required data and partial dates unchanged', async (mediaType, property) => {
    const isBook = mediaType === 'book';
    const reference = isBook ? candidate.reference : { ...candidate.reference, provider: 'wikidata', externalId: 'Q123' };
    await open(mediaType, reference.provider);
    click('Online search');
    click('Search online');
    expect(searchResults({ ...candidate, reference })).toBe(mediaType.toUpperCase());
    click('Select The Signal');
    if (isBook) click('Preview metadata');
    const getPreview = request('preview');
    expect(getPreview.request.params.has('editionId')).toBe(false);
    getPreview.flush({ ...preview(mediaType, { title: candidate.title, [property]: 'Source value' }), reference });
    harness.detectChanges();
    expect(field('work-' + property).value).toBe('Source value');
    expect(field('work-release-date').value).toBe('');
    expect(text()).toContain('Source year 2003');
    click('Add to my library');
    http.expectNone(endpoint + '/import');
    expect(text()).toContain('Select a release status.');
  });

  it.each([
    [200, true],
    [201, false],
  ] as const)('keeps edits and the cover across an edition preview refresh before confirming with HTTP %s', async (status, independent) => {
    await open();
    click('Online search');
    click('Search online');
    searchResults(candidate);
    click('Select The Signal');
    setField('add-edition', 'OL456M');
    click('Preview metadata');
    const getPreview = request('preview');
    expect(getPreview.request.params.get('editionId')).toBe('OL456M');
    const edition = { ...candidate.reference, externalId: 'OL456M', granularity: 'EDITION' };
    const selectedEdition = { edition, editionRights: { ...rights, sourceUrl: 'https://openlibrary.org/books/OL456M' } };
    getPreview.flush({
      ...preview('book', { title: candidate.title, author: 'Source Author', pageCount: 123, description: 'Licensed description' }),
      ...selectedEdition,
      descriptionRights: { ...rights, license: 'CC-BY-4.0' },
    });
    harness.detectChanges();
    expect(text()).toContain('Edition OL456M');
    expect(text()).toContain('Data sources');
    setField('work-title', 'My edited title');
    setField('work-release-status', 'Complete');
    if (independent) {
      click('Write my own description');
      expect(field('work-description').value).toBe('');
      setField('work-description', 'My independent description');
    } else {
      setField('work-description', 'Licensed description with edits');
    }
    await selectCover();
    click('Add to my library');
    const initial = http.expectOne({ method: 'POST', url: endpoint + '/import' });
    expect(initial.request.body).toMatchObject({ editionId: 'OL456M', personalCoverImage: png, media: { title: 'My edited title' } });
    initial.flush({ message: 'error.externalMedia.preview_changed' }, { status: 409, statusText: 'Conflict' });
    harness.detectChanges();
    expect(text()).toContain('usage rights changed');
    click('Add to my library');
    http.expectNone(endpoint + '/import');

    click('Refresh preview');
    request('preview').flush({
      ...preview('book', { title: 'Updated source title', author: 'Updated Author', pageCount: 124 }, 'updated'),
      ...selectedEdition,
    });
    harness.detectChanges();
    expect(field('work-title').value).toBe('My edited title');
    expect(field('work-author').value).toBe('Updated Author');
    expect(field('work-description').value).toBe(independent ? 'My independent description' : '');
    if (!independent) expect(text()).toContain('usage rights are no longer available');
    http.expectNone(endpoint + '/import');
    click('Add to my library');
    const confirm = http.expectOne({ method: 'POST', url: endpoint + '/import' });
    expect(confirm.request.body).toMatchObject({
      revision: 'updated',
      editionId: 'OL456M',
      personalCoverImage: png,
      media: {
        title: 'My edited title',
        author: 'Updated Author',
        pageCount: 124,
        description: independent ? 'My independent description' : null,
      },
      ...(independent ? { descriptionDerivedFromProvider: false } : {}),
    });
    confirm.flush({ media: { id: 21, hasPersonalCover: true } }, { status, statusText: 'Success' });
    harness.detectChanges();
    expect(text()).toContain(status === 200 ? 'already in your library' : 'was added to your library');
  });

  function searchResults(result: ExternalCandidate): string | null {
    const search = request('search');
    search.flush([result]);
    harness.detectChanges();
    return search.request.params.get('mediaType');
  }

  async function selectCover(): Promise<void> {
    const input = field('work-cover');
    const file = new File([Uint8Array.from(atob(png), value => value.charCodeAt(0))], 'cover.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { value: { item: () => file } });
    const readAsDataURL = FileReader.prototype.readAsDataURL;
    await new Promise<void>(resolve => {
      const read = jest.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader, blob: Blob) {
        this.addEventListener('loadend', () => resolve(), { once: true });
        readAsDataURL.call(this, blob);
      });
      input.dispatchEvent(new Event('change'));
      read.mockRestore();
    });
    harness.detectChanges();
  }
});
