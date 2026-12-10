import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';

import { fontAwesomeIcons } from 'app/config/font-awesome-icons';
import LibraryComponent from './library.component';
import { LibraryEntry } from './library.model';

describe('LibraryComponent', () => {
  const endpoint = 'api/library/entries';
  const shared = { hasCover: false, hasPersonalCover: false, releaseState: 'ONGOING', inLibrary: true } as const;
  const entries = [
    { media: { ...shared, id: 21, mediaType: 'anime', title: 'After the Signal' }, progressState: 'IN_PROGRESS', season: 2, episode: 3 },
    {
      media: { ...shared, id: 22, mediaType: 'book', title: 'Atlas of Quiet Places', overallRating: 8.25 },
      progressState: 'IN_PROGRESS',
      page: 51,
      personalRating: 9.5,
    },
    { media: { ...shared, id: 23, mediaType: 'comics', title: 'Beneath the Copper Sky' }, progressState: 'DROPPED', volume: 4 },
    { media: { ...shared, id: 24, mediaType: 'film', title: 'Echoes from Meridian' }, progressState: 'FINISHED' },
    { media: { ...shared, id: 25, mediaType: 'manga', title: 'Garden at the Last Station' }, progressState: 'IN_PROGRESS', chapter: 187 },
    {
      media: { ...shared, id: 26, mediaType: 'series', title: 'Signals After Midnight' },
      progressState: 'TO_CONSUME',
      season: 1,
      episode: 9,
    },
  ] satisfies LibraryEntry[];

  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    localStorage.removeItem('vault.library.view');
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([{ path: 'library', component: LibraryComponent }])],
    });
    TestBed.inject(FaIconLibrary).addIcons(...fontAwesomeIcons);
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    localStorage.removeItem('vault.library.view');
    http.verify();
  });

  function open(url: string): void {
    void RouterTestingHarness.create(url).then(result => (harness = result));
    tick();
  }

  function request(params: Record<string, string>): TestRequest {
    const result = http.expectOne(req => req.method === 'GET' && req.url === endpoint);
    expect(Object.fromEntries(new URL(result.request.urlWithParams, 'https://vault.example.invalid').searchParams)).toEqual(params);
    return result;
  }

  function page(): HTMLElement {
    return harness.routeNativeElement!;
  }

  function button(label: string): HTMLButtonElement {
    return Array.from(page().querySelectorAll('button')).find(
      element => (element.getAttribute('aria-label') ?? element.textContent?.trim()) === label,
    )!;
  }

  function click(label: string): void {
    harness.fixture.ngZone!.run(() => button(label).click());
    tick();
    harness.detectChanges();
  }

  function changeField(selector: string, value: string, event: 'input' | 'change'): void {
    const field = page().querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
    harness.fixture.ngZone!.run(() => {
      field.value = value;
      field.dispatchEvent(new Event(event, { bubbles: true }));
    });
  }

  it('displays the six media types with their personal progress, separately labelled ratings and a navigable detail link', fakeAsync(() => {
    open('/library');
    expect(page().querySelector('[role="status"]')?.textContent).toMatch(/loading/i);
    request({ page: '0', size: '10' }).flush(entries, { headers: { 'X-Total-Count': '6' } });
    harness.detectChanges();

    const text = page().textContent?.replace(/\s+/g, ' ');
    for (const { media } of entries) {
      expect(text).toContain(media.title);
    }
    for (const progress of [/Season 2.*Episode 3/, /Page 51/, /Volume 4/, /Chapter 187/, /Season 1.*Episode 9/]) {
      expect(text).toMatch(progress);
    }
    expect(text).toContain('My rating');
    expect(text).toContain('9.5');
    expect(text).toContain('Shared average');
    expect(text).toContain('8.25');
    expect(page().querySelector('a[href^="/catalog/24"]')).not.toBeNull();
    expect(button('Grid').getAttribute('aria-pressed')).toBe('true');
    click('List');
    expect(button('List').getAttribute('aria-pressed')).toBe('true');
    http.expectNone(req => req.url === endpoint);
  }));

  it('restores combined filters, cancels stale loading and resets pagination for search and status changes', fakeAsync(() => {
    open('/library?title=Previous&mediaType=BOOK&progressState=FINISHED&page=2&size=2');
    const filters = { page: '2', size: '2', title: 'Previous', mediaType: 'BOOK', progressState: 'FINISHED' };
    expect(page().querySelector<HTMLInputElement>('#library-title')?.value).toBe('Previous');
    expect(page().querySelector<HTMLSelectElement>('#library-type')?.value).toBe('BOOK');
    const previous = request(filters);

    changeField('#library-title', 'Atl', 'input');
    tick(250);
    changeField('#library-title', ' Atlas ', 'input');
    tick(299);
    http.expectNone(req => req.url === endpoint);
    tick(1);
    expect(previous.cancelled).toBe(true);
    request({ ...filters, title: 'Atlas', page: '0' }).flush([]);
    harness.detectChanges();

    click('In progress');
    request({ ...filters, title: 'Atlas', page: '0', progressState: 'IN_PROGRESS' }).flush([entries[1]], {
      headers: { 'X-Total-Count': '3' },
    });
    harness.detectChanges();
    expect(router.parseUrl(router.url).queryParams).toEqual({ title: 'Atlas', mediaType: 'BOOK', progressState: 'IN_PROGRESS', size: '2' });
    expect(button('Previous').disabled).toBe(true);
    expect(button('Next').disabled).toBe(false);

    click('Next');
    expect(document.activeElement).toBe(page().querySelector('[role="status"]'));
    request({ ...filters, title: 'Atlas', page: '1', progressState: 'IN_PROGRESS' }).flush([entries[1]], {
      headers: { 'X-Total-Count': '3' },
    });
    harness.detectChanges();
    expect(button('Next').disabled).toBe(true);
  }));

  it('reports list-loading errors, retries and distinguishes an empty library from no filter matches', fakeAsync(() => {
    open('/library');
    const defaults = { page: '0', size: '10' };
    request(defaults).flush(null, { status: 503, statusText: 'Service Unavailable' });
    harness.detectChanges();
    expect(page().querySelector('[role="alert"]')).not.toBeNull();

    click('Try again');
    request(defaults).flush([], { headers: { 'X-Total-Count': '0' } });
    harness.detectChanges();
    expect(page().querySelector('[role="alert"]')).toBeNull();
    expect(page().textContent).toMatch(/library is empty|no works in your library/i);
    const emptyActions = page().querySelector('[empty-library-action]');
    expect(emptyActions?.querySelector('a[href="/catalog/new?from=library"]')?.textContent).toContain('Add a work');
    expect(emptyActions?.querySelector('a[href="/catalog"]')?.textContent).toContain('Browse catalog');

    changeField('#library-type', 'MANGA', 'change');
    tick();
    request({ ...defaults, mediaType: 'MANGA' }).flush([], { headers: { 'X-Total-Count': '0' } });
    harness.detectChanges();
    expect(page().textContent).toMatch(/no works match/i);
    expect(page().querySelector('[empty-library-action]')).toBeNull();
  }));
});
