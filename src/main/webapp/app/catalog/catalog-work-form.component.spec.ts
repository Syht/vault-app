import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { Subject } from 'rxjs';

import { fontAwesomeIcons } from 'app/config/font-awesome-icons';
import { LibraryService } from 'app/library/library.service';
import { CatalogService } from './catalog.service';
import CatalogWorkFormComponent from './catalog-work-form.component';

@Component({ standalone: true, template: '<h1>Work details</h1>' })
class DestinationComponent {}

describe('CatalogWorkFormComponent', () => {
  const createEndpoint = 'api/library/entries';
  const editEndpoint = 'api/catalog/21';
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==';
  const manga = {
    id: 21,
    mediaType: 'manga',
    title: 'The Signal',
    releaseState: 'ONGOING',
    hasCover: false,
    hasPersonalCover: false,
    releaseDate: '2002-03-04',
    genres: ['SCI-FI', 'MYSTERY'],
    mangaka: 'Nori Aster',
    chaptersCount: 31,
    overallRating: 9.5,
    inLibrary: true,
  } as const;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'catalog/new', component: CatalogWorkFormComponent },
          { path: 'catalog/:mediaId/edit', component: CatalogWorkFormComponent },
          { path: 'catalog/:mediaId', component: DestinationComponent },
          { path: 'catalog', component: DestinationComponent },
        ]),
      ],
    });
    TestBed.inject(FaIconLibrary).addIcons(...fontAwesomeIcons);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function field(harness: RouterTestingHarness, name: string): HTMLInputElement {
    const label = Array.from(harness.routeNativeElement?.querySelectorAll('label') ?? []).find(
      element => element.textContent?.trim().replace(/\s*\*\s*$/, '') === name,
    );
    if (!label?.control) {
      throw new Error(`Missing form control with label "${name}"`);
    }
    return label.control as HTMLInputElement;
  }

  function setField(harness: RouterTestingHarness, name: string, value: string): void {
    const control = field(harness, name);
    control.value =
      control instanceof HTMLSelectElement
        ? (Array.from(control.options).find(option => option.textContent?.trim() === value)?.value ?? value)
        : value;
    control.dispatchEvent(new Event(control.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    harness.detectChanges();
  }

  function submit(harness: RouterTestingHarness): void {
    harness.routeNativeElement?.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    harness.detectChanges();
  }

  function chooseType(harness: RouterTestingHarness, name: string): void {
    const label = Array.from(harness.routeNativeElement?.querySelectorAll<HTMLElement>('label, button') ?? []).find(
      element => element.textContent?.trim() === name,
    );
    if (!label) {
      throw new Error(`Media type "${name}" is not available`);
    }
    label.click();
    harness.detectChanges();
  }

  it.each([
    ['Anime', 'Studio'],
    ['Manga', 'Mangaka'],
    ['Book', 'Author'],
    ['Comics', 'Writer'],
    ['Movie', 'Director'],
    ['Series', 'Showrunner'],
  ])('shows the specific editor for %s', async (mediaType, label) => {
    const harness = await RouterTestingHarness.create('/catalog/new');
    chooseType(harness, mediaType);

    expect(field(harness, label)).toBeDefined();
    expect(field(harness, 'Title')).toBeDefined();
  });

  it('keeps selected genre names visible when the genre options are closed', async () => {
    const harness = await RouterTestingHarness.create('/catalog/new');
    const details = harness.routeNativeElement?.querySelector<HTMLDetailsElement>('.work-genre-picker');
    expect(details).toBeDefined();
    details!.open = true;
    const genre = Array.from(details!.querySelectorAll('label')).find(element => element.textContent?.trim() === 'Fantasy');
    expect(genre).toBeDefined();
    genre!.querySelector('input')!.click();
    details!.open = false;
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('[aria-label="Selected genres"] li')?.textContent?.trim()).toBe('Fantasy');
  });

  it('rejects a whitespace-only title and fields outside the int32 range', async () => {
    const harness = await RouterTestingHarness.create('/catalog/new');
    chooseType(harness, 'Manga');
    setField(harness, 'Release status', 'Ongoing');
    setField(harness, 'Title', '\u2003\u00a0');
    submit(harness);
    http.expectNone({ method: 'POST', url: createEndpoint });

    setField(harness, 'Title', 'A valid title');
    setField(harness, 'Chapters', '2147483648');
    submit(harness);
    http.expectNone({ method: 'POST', url: createEndpoint });
  });

  it('keeps entered values after validation failure and ignores a second submission while busy', async () => {
    const harness = await RouterTestingHarness.create('/catalog/new');
    chooseType(harness, 'Manga');
    setField(harness, 'Release status', 'Ongoing');
    setField(harness, 'Title', 'A new work');
    setField(harness, 'Mangaka', 'Nori Aster');
    submit(harness);
    submit(harness);

    const request = http.expectOne({ method: 'POST', url: createEndpoint });
    expect(request.request.body).toMatchObject({ title: 'A new work', mediaType: 'manga', mangaka: 'Nori Aster' });
    expect(request.request.body.id).toBeUndefined();
    expect(request.request.body.releaseDate ?? null).toBeNull();
    request.flush({ message: 'error.catalog.invalid' }, { status: 400, statusText: 'Bad Request' });
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent).toMatch(/invalid|review/i);
    expect(field(harness, 'Title').value).toBe('A new work');
    expect(field(harness, 'Mangaka').value).toBe('Nori Aster');
  });

  it.each([
    { status: 201, created: 'true', result: /new work created and added/i },
    { status: 201, created: 'false', result: /existing work added.*shared catalog details were kept/i },
    { status: 200, created: 'false', result: /already in your library.*shared catalog details were kept/i },
    { status: 201, created: null, result: /^the work is in your library\.$/i },
  ])('reports the result of HTTP $status with creation header $created', async ({ status, created, result }) => {
    const harness = await RouterTestingHarness.create('/catalog/new');
    chooseType(harness, 'Manga');
    setField(harness, 'Title', manga.title);
    setField(harness, 'Release status', 'Ongoing');
    submit(harness);

    http.expectOne({ method: 'POST', url: createEndpoint }).flush(
      { media: manga, progressState: 'TO_CONSUME' },
      {
        status,
        statusText: status === 201 ? 'Created' : 'OK',
        headers: created == null ? {} : { 'X-Catalog-Work-Created': created },
      },
    );
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('[role="status"]')?.textContent?.trim()).toMatch(result);
    expect(harness.routeNativeElement?.querySelector('a')?.getAttribute('href')).toBe('/catalog/21');
  });

  it('loads the edit form, preserves the type, and keeps edits on a duplicate conflict', async () => {
    const harness = await RouterTestingHarness.create('/catalog/21/edit');
    http.expectOne({ method: 'GET', url: editEndpoint }).flush(manga);
    harness.detectChanges();
    expect(field(harness, 'Title').value).toBe(manga.title);
    expect(harness.routeNativeElement?.textContent).toMatch(/shared/i);
    expect(harness.routeNativeElement?.querySelector('input[type="radio"]')).toBeNull();
    const coverNotice = field(harness, 'Shared cover image').getAttribute('aria-describedby');
    expect(harness.routeNativeElement?.querySelector(`#${coverNotice}`)?.textContent).toMatch(/right to share/);

    setField(harness, 'Title', 'Edited title');
    setField(harness, 'Mangaka', '');
    submit(harness);
    const request = http.expectOne({ method: 'PUT', url: editEndpoint });
    const body = request.request.body;
    expect(body).toMatchObject({ title: 'Edited title', mediaType: 'manga', chaptersCount: 31, genres: manga.genres, coverAction: 'KEEP' });
    expect(body).not.toHaveProperty('coverImage');
    expect(body.mangaka ?? null).toBeNull();
    expect(body.overallRating).toBeUndefined();
    expect(body.inLibrary).toBeUndefined();
    request.flush({ message: 'error.catalog.duplicate' }, { status: 409, statusText: 'Conflict' });
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent).toMatch(/already exists/i);
    expect(field(harness, 'Title').value).toBe('Edited title');
    expect(field(harness, 'Mangaka').value).toBe('');
  });

  it('sends an explicit removal without an image payload', async () => {
    const harness = await RouterTestingHarness.create('/catalog/21/edit');
    http.expectOne({ method: 'GET', url: editEndpoint }).flush({ ...manga, hasCover: true, hasPersonalCover: false });
    harness.detectChanges();

    const remove = Array.from(harness.routeNativeElement?.querySelectorAll('button') ?? []).find(
      button => button.textContent?.trim() === 'Remove cover',
    );
    expect(remove).toBeDefined();
    remove!.click();
    submit(harness);
    const request = http.expectOne({ method: 'PUT', url: editEndpoint });
    expect(request.request.body).toMatchObject({ coverAction: 'REMOVE' });
    expect(request.request.body).not.toHaveProperty('coverImage');
    request.flush(manga);
  });

  async function selectCover(harness: RouterTestingHarness, label: string): Promise<void> {
    const input = field(harness, label);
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
  }

  it.each([false, true])('sends one cover to the selected destination (shared: %s)', async shared => {
    const harness = await RouterTestingHarness.create('/catalog/new');
    shareChoice(harness, shared);
    setField(harness, 'Title', 'A new work');
    setField(harness, 'Release status', 'Ongoing');
    await selectCover(harness, 'Cover image');
    harness.detectChanges();
    submit(harness);

    const request = http.expectOne({ method: 'POST', url: createEndpoint });
    expect(request.request.body).toHaveProperty(shared ? 'coverImage' : 'personalCoverImage', png);
    expect(request.request.body).not.toHaveProperty(shared ? 'personalCoverImage' : 'coverImage');
    request.flush({ media: manga, progressState: 'TO_CONSUME' });
  });

  function shareChoice(harness: RouterTestingHarness, shared: boolean): void {
    const personal = harness.routeNativeElement?.querySelector<HTMLInputElement>('#work-personal-cover');
    const common = harness.routeNativeElement?.querySelector<HTMLInputElement>('#work-shared-cover');
    expect(personal?.checked).toBe(true);
    expect(common?.checked).toBe(false);
    if (shared) {
      common!.click();
      harness.detectChanges();
    }
  }

  it('sends the selected JPEG or PNG only as the replacement payload', async () => {
    const harness = await RouterTestingHarness.create('/catalog/21/edit');
    http.expectOne({ method: 'GET', url: editEndpoint }).flush({ ...manga, hasCover: true, hasPersonalCover: false });
    harness.detectChanges();

    await selectCover(harness, 'Shared cover image');
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('.work-cover-preview img')?.getAttribute('src')).toBe(`data:image/png;base64,${png}`);

    submit(harness);
    const request = http.expectOne({ method: 'PUT', url: editEndpoint });
    expect(request.request.body).toMatchObject({ coverAction: 'REPLACE', coverImage: png });
    request.flush({ ...manga, hasCover: true, hasPersonalCover: false });
  });

  it('preserves existing optional whitespace and an empty value when editing a different field', async () => {
    const harness = await RouterTestingHarness.create('/catalog/21/edit');
    http.expectOne({ method: 'GET', url: editEndpoint }).flush({
      ...manga,
      description: '  ',
      mangaka: ' ',
      illustrator: '',
    });
    harness.detectChanges();

    setField(harness, 'Title', 'Revised title');
    submit(harness);
    const request = http.expectOne({ method: 'PUT', url: editEndpoint });
    expect(request.request.body).toMatchObject({ title: 'Revised title', description: '  ', mangaka: ' ', illustrator: '' });
    request.flush({ ...manga, ...request.request.body });
    harness.detectChanges();
  });

  it('waits for a pending catalog deletion before loading the edit form', async () => {
    const library = TestBed.inject(LibraryService);
    const catalog = TestBed.inject(CatalogService);
    library.enqueueMutation(21, () => catalog.delete('21'));
    const deletion = http.expectOne({ method: 'DELETE', url: editEndpoint });

    const harness = await RouterTestingHarness.create('/catalog/21/edit');
    http.expectNone({ method: 'GET', url: editEndpoint });
    deletion.flush(null, { status: 204, statusText: 'No Content' });
    http.expectOne({ method: 'GET', url: editEndpoint }).flush(null, { status: 404, statusText: 'Not Found' });
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent).toMatch(/could not be loaded/i);
    expect(harness.routeNativeElement?.querySelector('form')).toBeNull();
  });

  it('serializes work replacement with an outstanding mutation for that work', async () => {
    const harness = await RouterTestingHarness.create('/catalog/21/edit');
    http.expectOne({ method: 'GET', url: editEndpoint }).flush(manga);
    harness.detectChanges();

    const pending = new Subject<void>();
    TestBed.inject(LibraryService).enqueueMutation(21, () => pending);
    setField(harness, 'Title', 'Queued title');
    submit(harness);
    http.expectNone({ method: 'PUT', url: editEndpoint });

    pending.complete();
    const request = http.expectOne({ method: 'PUT', url: editEndpoint });
    expect(request.request.body.title).toBe('Queued title');
    request.flush({ ...manga, title: 'Queued title' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('[role="status"]')?.textContent).toMatch(/shared catalog details updated/i);
  });
});
