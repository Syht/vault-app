import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { of } from 'rxjs';

import CatalogDetailComponent from 'app/catalog/catalog-detail.component';
import { CatalogMedia } from 'app/catalog/catalog.model';
import { ExternalMediaService } from 'app/catalog/external-media.service';
import { fontAwesomeIcons } from 'app/config/font-awesome-icons';
import { StateStorageService } from 'app/core/auth/state-storage.service';
import { LibraryEntry, ProgressField } from './library.model';

describe('Personal tracking on catalog details', () => {
  const mediaId = 21;
  const endpoint = `api/library/entries/${mediaId}`;
  const catalogEndpoint = `api/catalog/${mediaId}`;
  const common = {
    id: mediaId,
    hasCover: false,
    hasPersonalCover: false,
    title: 'The Signal',
    releaseState: 'ONGOING',
    inLibrary: true,
    overallRating: 8.25,
  } as const;
  const book: CatalogMedia = { ...common, mediaType: 'book', pageCount: 30 };
  const anime: CatalogMedia = { ...common, mediaType: 'anime', episodesCount: 12 };
  const progressFields: ProgressField[] = ['page', 'volume', 'chapter', 'season', 'episode'];
  const variants: { media: CatalogMedia; fields: ProgressField[]; position: Partial<Record<ProgressField, number>> }[] = [
    { media: anime, fields: ['season', 'episode'], position: { season: 1, episode: 3 } },
    { media: book, fields: ['page'], position: { page: 51 } },
    { media: { ...common, mediaType: 'comics' }, fields: ['volume'], position: { volume: 4 } },
    { media: { ...common, mediaType: 'manga' }, fields: ['chapter'], position: { chapter: 187 } },
    { media: { ...common, mediaType: 'series' }, fields: ['season', 'episode'], position: { season: 2, episode: 5 } },
    { media: { ...common, mediaType: 'film' }, fields: [], position: {} },
  ];

  let harness: RouterTestingHarness;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ExternalMediaService, useValue: { provenance: () => of([]) } },
        provideRouter([{ path: 'catalog/:mediaId', component: CatalogDetailComponent }]),
      ],
    });
    TestBed.inject(FaIconLibrary).addIcons(...fontAwesomeIcons);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function entry(media: CatalogMedia, fields: Partial<LibraryEntry> = {}): LibraryEntry {
    return { media, progressState: 'IN_PROGRESS', ...fields };
  }

  async function open(media: CatalogMedia, current?: LibraryEntry): Promise<void> {
    harness = await RouterTestingHarness.create(`/catalog/${mediaId}`);
    http.expectOne({ method: 'GET', url: catalogEndpoint }).flush(media);
    harness.detectChanges();
    if (current) {
      http.expectOne({ method: 'GET', url: endpoint }).flush(current);
      harness.detectChanges();
    }
  }

  function page(): HTMLElement {
    return harness.routeNativeElement!;
  }

  function tracking(): HTMLElement {
    return page().querySelector('jhi-library-tracking')!;
  }

  function field(name: string): HTMLInputElement | HTMLSelectElement {
    return tracking().querySelector(`#tracking-${name}`)!;
  }

  function update(name: string, value: string): void {
    const control = field(name);
    if (control instanceof HTMLSelectElement) {
      control.value = Array.from(control.options).find(option => option.textContent?.trim() === value)!.value;
    } else {
      control.value = value;
    }
    control.dispatchEvent(new Event(control instanceof HTMLInputElement ? 'input' : 'change', { bubbles: true }));
    harness.detectChanges();
  }

  function selected(name: string): string | undefined {
    const control = field(name) as HTMLSelectElement;
    return control.selectedOptions.item(0)?.textContent?.trim();
  }

  function ratingControl(): HTMLElement {
    return tracking().querySelector('[role="slider"]')!;
  }

  function shownRating(): string | undefined {
    return tracking().querySelector('.tracking-rating-value')?.textContent?.trim();
  }

  function dispatchRatingPointer(type: string, value: number, pointerType = 'mouse', buttons = 0): void {
    const control = ratingControl();
    control.getBoundingClientRect = () => ({ left: 0, width: 200 }) as DOMRect;
    control.setPointerCapture = jest.fn();
    control.hasPointerCapture = () => false;
    const event = new MouseEvent(type, { clientX: value * 20 - 5, button: 0, buttons, bubbles: true });
    Object.assign(event, { pointerType, pointerId: 1, isPrimary: true });
    control.dispatchEvent(event);
    harness.detectChanges();
  }

  function clickRating(value: number): void {
    dispatchRatingPointer('pointerdown', value, 'mouse', 1);
    dispatchRatingPointer('pointerup', value);
  }

  function button(label: string): HTMLButtonElement {
    return Array.from(tracking().querySelectorAll('button')).find(
      element => (element.getAttribute('aria-label') ?? element.textContent?.trim()) === label,
    )!;
  }

  function click(label: string): void {
    button(label).click();
    harness.detectChanges();
  }

  function expectCatalogStatus(label: string, rating: string): void {
    const summary = page().querySelector('.detail-summary')?.textContent;
    expect(summary).toContain(label);
    expect(summary).toContain(rating);
  }

  it.each(variants)('uses the specific progress controls and request body for $media.mediaType', async ({ media, fields, position }) => {
    await open(media, entry(media));
    expect(progressFields.filter(key => tracking().querySelector(`#tracking-${key}`) !== null)).toEqual(fields);
    expect(selected('status')).toBe('In progress');
    for (const key of fields) {
      expect(tracking().querySelector(`label[for="tracking-${key}"]`)?.textContent?.trim()).toBeTruthy();
      update(key, String(position[key]));
    }
    if (fields.length === 0) {
      expect(button('Save progress')).toBeUndefined();
      http.expectNone(`${endpoint}/progress`);
      return;
    }
    click('Save progress');
    const request = http.expectOne({ method: 'PUT', url: `${endpoint}/progress` });
    expect(request.request.body).toEqual(position);
    request.flush(entry(media, position));
    harness.detectChanges();
    for (const key of fields) {
      expect(field(key).value).toBe(String(position[key]));
    }
  });

  it('adds and replaces a private cover, then restores the shared cover', async () => {
    await open(book, entry(book));
    expect(tracking().textContent).toContain('Only you can see this cover.');
    expect(button('Choose personal cover')).toBeDefined();
    const coverInput = field('personal-cover');
    for (const name of ['first.png', 'replacement.png']) {
      const file = new File(['cover'], name, { type: 'image/png' });
      Object.defineProperty(coverInput, 'files', { configurable: true, value: { item: () => file } });
      coverInput.dispatchEvent(new Event('change'));
      const upload = http.expectOne({ method: 'PUT', url: `${endpoint}/cover` });
      expect(upload.request.body).toBe(file);
      upload.flush(null, { status: 204, statusText: 'No Content' });
      harness.detectChanges();
      expect(button('Replace personal cover')).toBeDefined();
    }

    click('Restore shared cover');
    http.expectOne({ method: 'DELETE', url: `${endpoint}/cover` }).flush(null, { status: 204, statusText: 'No Content' });
    harness.detectChanges();
    expect(button('Choose personal cover')).toBeDefined();
  });

  it('accepts a complete season and episode pair only when both values are positive int32 positions', async () => {
    await open(anime, entry(anime));
    update('season', '1');
    for (const invalid of ['', '0', '-1', '1.5', '2147483648']) {
      update('episode', invalid);
      click('Save progress');
      http.expectNone(`${endpoint}/progress`);
    }
    update('episode', '2147483647');
    click('Save progress');
    const request = http.expectOne({ method: 'PUT', url: `${endpoint}/progress` });
    expect(request.request.body).toEqual({ season: 1, episode: 2147483647 });
    request.flush(entry(anime, { season: 1, episode: 2147483647 }));
  });

  it('keeps a failed progress draft, retries it and clears a saved position on a 204 response', async () => {
    await open(book, entry(book, { page: 7 }));
    update('page', '12');
    click('Save progress');
    http.expectOne({ method: 'PUT', url: `${endpoint}/progress` }).flush(null, { status: 503, statusText: 'Service Unavailable' });
    harness.detectChanges();
    expect(tracking().querySelector('[role="alert"]')).not.toBeNull();
    expect(field('page').value).toBe('12');

    click('Save progress');
    const retry = http.expectOne({ method: 'PUT', url: `${endpoint}/progress` });
    expect(retry.request.body).toEqual({ page: 12 });
    retry.flush(entry(book, { page: 12 }));
    harness.detectChanges();
    expect(tracking().querySelector('[role="alert"]')).toBeNull();

    click('Clear progress');
    http.expectOne({ method: 'DELETE', url: `${endpoint}/progress` }).flush(null, { status: 204, statusText: 'No Content' });
    harness.detectChanges();
    expect(field('page').value).toBe('');
  });

  it('keeps a progress draft edited while the earlier position is being saved', async () => {
    await open(book, entry(book, { page: 7 }));
    update('page', '12');
    click('Save progress');
    const firstWrite = http.expectOne({ method: 'PUT', url: `${endpoint}/progress` });
    update('page', '13');
    firstWrite.flush(entry(book, { page: 12 }));
    harness.detectChanges();
    expect(field('page').value).toBe('13');

    click('Save progress');
    const secondWrite = http.expectOne({ method: 'PUT', url: `${endpoint}/progress` });
    expect(secondWrite.request.body).toEqual({ page: 13 });
    secondWrite.flush(entry(book, { page: 13 }));
  });

  it('serializes progress, status and half-step rating writes and updates the shared average from the server', async () => {
    await open(book, entry(book, { page: 7, personalRating: 8 }));

    update('page', '12');
    click('Save progress');
    const progressWrite = http.expectOne({ method: 'PUT', url: `${endpoint}/progress` });
    update('status', 'Finished');
    clickRating(9.5);
    http.expectNone(`${endpoint}/progress-state`);
    http.expectNone(`${endpoint}/rating`);

    progressWrite.flush(entry(book, { page: 12, personalRating: 8 }));
    const statusWrite = http.expectOne({ method: 'PUT', url: `${endpoint}/progress-state` });
    expect(statusWrite.request.body).toEqual({ progressState: 'FINISHED' });
    http.expectNone(`${endpoint}/rating`);

    statusWrite.flush(entry(book, { page: 12, progressState: 'FINISHED', personalRating: 8 }));
    const ratingWrite = http.expectOne({ method: 'PUT', url: `${endpoint}/rating` });
    expect(ratingWrite.request.body).toEqual({ personalRating: 9.5 });
    ratingWrite.flush(entry({ ...book, overallRating: 8.75 }, { page: 12, progressState: 'FINISHED', personalRating: 9.5 }));
    harness.detectChanges();
    expect(selected('status')).toBe('Finished');
    expect(field('page').value).toBe('12');
    expect(shownRating()).toBe('9.5 / 10');
    expectCatalogStatus('In your library', '8.75');
  });

  it('clears the rating and permits retrying a failed shared-average refresh without repeating the deletion', async () => {
    await open(book, entry(book, { personalRating: 9.5 }));
    click('Clear rating');
    http.expectOne({ method: 'DELETE', url: `${endpoint}/rating` }).flush(null, { status: 204, statusText: 'No Content' });
    http.expectOne({ method: 'GET', url: catalogEndpoint }).flush(null, { status: 503, statusText: 'Service Unavailable' });
    harness.detectChanges();
    expect(shownRating()).toBe('No rating');
    expect(tracking().querySelector('[role="alert"]')?.textContent).toMatch(/shared average/i);

    click('Refresh shared average');
    http.expectNone(`${endpoint}/rating`);
    http.expectOne({ method: 'GET', url: catalogEndpoint }).flush({ ...book, overallRating: 7.5 });
    harness.detectChanges();
    expect(shownRating()).toBe('No rating');
    expectCatalogStatus('In your library', '7.50');
  });

  it('previews hovered half stars without saving and restores the current value on leave', async () => {
    await open(book, entry(book, { personalRating: 8 }));

    dispatchRatingPointer('pointermove', 3.5);
    expect(shownRating()).toBe('3.5 / 10');
    expect(ratingControl().querySelectorAll('.tracking-star-fill')).toHaveLength(4);
    expect(ratingControl().querySelectorAll('.tracking-star-half')).toHaveLength(1);
    expect(ratingControl().getAttribute('aria-valuenow')).toBe('8');
    dispatchRatingPointer('pointerleave', 3.5);
    expect(shownRating()).toBe('8.0 / 10');
    http.expectNone(`${endpoint}/rating`);
  });

  it.each(['mouse', 'touch'])('saves only the final half-step after continuous %s movement', async pointerType => {
    await open(book, entry(book, { personalRating: 8 }));
    dispatchRatingPointer('pointerdown', 1.5, pointerType, 1);
    expect(shownRating()).toBe('1.5 / 10');
    dispatchRatingPointer('pointermove', 6, pointerType, 1);
    expect(shownRating()).toBe('6.0 / 10');
    dispatchRatingPointer('pointermove', 5.5, pointerType, 1);
    expect(shownRating()).toBe('5.5 / 10');
    http.expectNone(`${endpoint}/rating`);

    dispatchRatingPointer('pointerup', 4.5, pointerType);
    const request = http.expectOne({ method: 'PUT', url: `${endpoint}/rating` });
    expect(request.request.body).toEqual({ personalRating: 4.5 });
    request.flush(entry(book, { personalRating: 4.5 }));
    dispatchRatingPointer('lostpointercapture', 4.5, pointerType);
    expect(shownRating()).toBe('4.5 / 10');
    http.expectNone(`${endpoint}/rating`);
  });

  it.each(['pointercancel', 'lostpointercapture'])('cancels the preview on %s and ignores a late release', async event => {
    await open(book, entry(book, { personalRating: 8 }));
    dispatchRatingPointer('pointerdown', 2.5, 'touch', 1);
    expect(shownRating()).toBe('2.5 / 10');

    dispatchRatingPointer(event, 2.5, 'touch');
    dispatchRatingPointer('pointerup', 2.5, 'touch');
    expect(shownRating()).toBe('8.0 / 10');
    http.expectNone(`${endpoint}/rating`);
  });

  it('cancels a keyboard-focused drag with Escape and releases the active pointer', async () => {
    await open(book, entry(book, { personalRating: 8 }));
    dispatchRatingPointer('pointerdown', 2.5, 'mouse', 1);
    expect(shownRating()).toBe('2.5 / 10');

    const control = ratingControl();
    control.hasPointerCapture = () => true;
    control.releasePointerCapture = jest.fn();
    control.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(control.releasePointerCapture).toHaveBeenCalledWith(1);
    dispatchRatingPointer('pointerup', 2.5);
    expect(shownRating()).toBe('8.0 / 10');
    http.expectNone(`${endpoint}/rating`);
  });

  it('supports keyboard half steps, clamps at the minimum, and restores the saved value on error', async () => {
    await open(book, entry(book, { personalRating: 1 }));
    ratingControl().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    http.expectNone(`${endpoint}/rating`);

    ratingControl().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    harness.detectChanges();
    expect(shownRating()).toBe('1.5 / 10');
    const request = http.expectOne({ method: 'PUT', url: `${endpoint}/rating` });
    expect(request.request.body).toEqual({ personalRating: 1.5 });
    request.flush(null, { status: 503, statusText: 'Service Unavailable' });
    harness.detectChanges();
    expect(shownRating()).toBe('1.0 / 10');
    expect(tracking().querySelector('[role="alert"]')?.textContent).toMatch(/rating could not be saved/i);
  });

  it('adds an existing catalog work, then requires confirmation to remove only its personal entry', async () => {
    await open({ ...book, inLibrary: false });
    http.expectNone(endpoint);
    click('Add to my library');
    http
      .expectOne({ method: 'PUT', url: endpoint })
      .flush(entry(book, { progressState: 'TO_CONSUME' }), { status: 201, statusText: 'Created' });
    harness.detectChanges();
    expect(selected('status')).toBe('To consume');
    expectCatalogStatus('In your library', '8.25');

    click('Remove from my library');
    http.expectNone({ method: 'DELETE', url: endpoint });
    click('Cancel');
    http.expectNone({ method: 'DELETE', url: endpoint });
    click('Remove from my library');
    click('Remove');
    http.expectOne({ method: 'DELETE', url: endpoint }).flush(null, { status: 204, statusText: 'No Content' });
    http.expectOne({ method: 'GET', url: catalogEndpoint }).flush({ ...book, inLibrary: false, overallRating: null });
    harness.detectChanges();
    expectCatalogStatus('Not in your library', 'No ratings yet');
    expect(button('Add to my library')).toBeTruthy();
    expect(page().querySelector('h1')?.textContent?.trim()).toBe(book.title);
  });

  it('keeps the library origin and combined filters in the back link', async () => {
    const params = new URLSearchParams({
      from: 'library',
      title: 'Signal',
      mediaType: 'BOOK',
      progressState: 'FINISHED',
      page: '2',
      size: '5',
    });
    harness = await RouterTestingHarness.create(`/catalog/${mediaId}?${params}`);
    http.expectOne({ method: 'GET', url: catalogEndpoint }).flush({ ...book, inLibrary: false });
    harness.detectChanges();

    const href = page().querySelector('a.detail-back')?.getAttribute('href') ?? '';
    const back = new URL(href, 'https://vault.example.invalid');
    params.delete('from');
    expect(back.pathname).toBe('/library');
    expect(Object.fromEntries(back.searchParams)).toEqual(Object.fromEntries(params));
  });

  it('cancels the previous work’s pending tracking read when navigating to a new work', async () => {
    await open(book);
    const previous = http.expectOne({ method: 'GET', url: endpoint });
    expect(tracking().querySelector('[role="status"]')?.textContent).toMatch(/loading/i);

    await harness.navigateByUrl('/catalog/22');
    const next = { ...anime, id: 22, title: 'After the Signal' };
    http.expectOne({ method: 'GET', url: 'api/catalog/22' }).flush(next);
    harness.detectChanges();
    http.expectOne({ method: 'GET', url: 'api/library/entries/22' }).flush(entry(next, { season: 2, episode: 3 }));
    harness.detectChanges();

    expect(previous.cancelled).toBe(true);
    expect(page().querySelector('h1')?.textContent?.trim()).toBe(next.title);
    expect(field('page')).toBeNull();
    expect(field('season').value).toBe('2');
    expect(field('episode').value).toBe('3');
  });

  it('finishes a progress write and its queued rating when navigating to a different work', async () => {
    await open(book, entry(book, { page: 7 }));
    update('page', '12');
    click('Save progress');
    const progressWrite = http.expectOne({ method: 'PUT', url: `${endpoint}/progress` });
    clickRating(9.5);
    http.expectNone(`${endpoint}/rating`);

    await harness.navigateByUrl('/catalog/22');
    const next = { ...anime, id: 22, title: 'After the Signal', inLibrary: false };
    http.expectOne({ method: 'GET', url: 'api/catalog/22' }).flush(next);
    harness.detectChanges();
    expect(progressWrite.cancelled).toBe(false);

    progressWrite.flush(entry(book, { page: 12 }));
    const ratingWrite = http.expectOne({ method: 'PUT', url: `${endpoint}/rating` });
    expect(ratingWrite.request.body).toEqual({ personalRating: 9.5 });
    ratingWrite.flush(entry({ ...book, overallRating: 8.75 }, { page: 12, personalRating: 9.5 }));
    harness.detectChanges();

    expect(page().querySelector('h1')?.textContent?.trim()).toBe(next.title);
    expect(button('Add to my library')).toBeTruthy();
    expectCatalogStatus('Not in your library', '8.25');
  });

  it('discards queued work when the session that submitted it signs out', async () => {
    const storage = TestBed.inject(StateStorageService);
    storage.storeAuthenticationToken('test-session', false);
    try {
      await open(book, entry(book, { page: 7, personalRating: 8 }));
      update('page', '12');
      click('Save progress');
      const progressWrite = http.expectOne({ method: 'PUT', url: `${endpoint}/progress` });
      clickRating(9.5);
      http.expectNone(`${endpoint}/rating`);

      storage.clearAuthenticationToken();
      progressWrite.flush(entry(book, { page: 12, personalRating: 8 }));
      harness.detectChanges();
      http.expectNone(`${endpoint}/rating`);
      expect(shownRating()).toBe('8.0 / 10');
    } finally {
      storage.clearAuthenticationToken();
    }
  });

  it('shows a tracking load failure independently of the visible catalog work and retries the personal entry', async () => {
    await open(book);
    http.expectOne({ method: 'GET', url: endpoint }).flush(null, { status: 503, statusText: 'Service Unavailable' });
    harness.detectChanges();
    expect(page().querySelector('h1')?.textContent?.trim()).toBe(book.title);
    expect(tracking().querySelector('[role="alert"]')).not.toBeNull();
    expect(field('page')).toBeNull();

    click('Try again');
    http.expectOne({ method: 'GET', url: endpoint }).flush(entry(book, { page: 17 }));
    harness.detectChanges();
    expect(tracking().querySelector('[role="alert"]')).toBeNull();
    expect(field('page').value).toBe('17');
  });
});
