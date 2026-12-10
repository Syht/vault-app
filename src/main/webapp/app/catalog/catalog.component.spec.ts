import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';

import { fontAwesomeIcons } from 'app/config/font-awesome-icons';
import CatalogComponent from './catalog.component';
import { CatalogMedia } from './catalog.model';

describe('CatalogComponent', () => {
  const work: CatalogMedia = {
    id: 21,
    mediaType: 'anime',
    title: 'The Signal',
    hasCover: false,
    hasPersonalCover: false,
    releaseState: 'ONGOING',
    genres: ['SCI-FI'],
  };
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    localStorage.removeItem('vault.catalog.view');
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([{ path: 'catalog', component: CatalogComponent }])],
    });
    TestBed.inject(FaIconLibrary).addIcons(...fontAwesomeIcons);
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    localStorage.removeItem('vault.catalog.view');
    http.verify();
  });

  function open(url: string): void {
    void RouterTestingHarness.create(url).then(result => (harness = result));
    tick();
  }

  function catalogRequest(params: Record<string, string>): TestRequest {
    const request = http.expectOne(req => req.method === 'GET' && req.url === 'api/catalog');
    expect(Object.fromEntries(new URL(request.request.urlWithParams, 'https://vault.example.invalid').searchParams)).toEqual(params);
    return request;
  }

  function changeField(selector: string, value: string, event: 'input' | 'change'): void {
    const field = harness.routeNativeElement!.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
    harness.fixture.ngZone!.run(() => {
      field.value = value;
      field.dispatchEvent(new Event(event, { bubbles: true }));
    });
  }

  function button(label: string): HTMLButtonElement {
    return Array.from(harness.routeNativeElement!.querySelectorAll('button')).find(element => element.textContent?.trim() === label)!;
  }

  function click(label: string): void {
    harness.fixture.ngZone!.run(() => button(label).click());
    tick();
    harness.detectChanges();
  }

  it('initializes all controls from the URL and debounces the final title while resetting pagination', fakeAsync(() => {
    open('/catalog?title=Previous&mediaType=ANIME&releaseState=ONGOING&genre=SCI-FI&page=2&size=5');
    const filters = { page: '2', size: '5', title: 'Previous', mediaType: 'ANIME', releaseState: 'ONGOING', genre: 'SCI-FI' };
    expect(harness.routeNativeElement!.querySelector<HTMLInputElement>('#catalog-title')?.value).toBe('Previous');
    expect(harness.routeNativeElement!.querySelector<HTMLSelectElement>('#catalog-type')?.value).toBe('ANIME');
    expect(harness.routeNativeElement!.querySelector<HTMLSelectElement>('#catalog-release')?.value).toBe('ONGOING');
    expect(harness.routeNativeElement!.querySelector<HTMLSelectElement>('#catalog-genre')?.value).toBe('SCI-FI');
    const initialRequest = catalogRequest(filters);

    changeField('#catalog-title', 'Sig', 'input');
    tick(250);
    changeField('#catalog-title', '  Signal  ', 'input');
    tick(299);
    http.expectNone(req => req.url === 'api/catalog');
    tick(1);

    expect(initialRequest.cancelled).toBe(true);
    catalogRequest({ ...filters, title: 'Signal', page: '0' }).flush([work], { headers: { 'X-Total-Count': '1' } });
    harness.detectChanges();
    expect(router.parseUrl(router.url).queryParams).toEqual({
      title: 'Signal',
      mediaType: 'ANIME',
      releaseState: 'ONGOING',
      genre: 'SCI-FI',
      size: '5',
    });
    expect(harness.routeNativeElement?.querySelector('jhi-media-card h2')?.textContent?.trim()).toBe('The Signal');
  }));

  it('uses the server total to enable pagination and preserves filters in the detail link and the next page', fakeAsync(() => {
    open('/catalog?mediaType=ANIME&genre=SCI-FI&size=1');
    const filters = { page: '0', size: '1', mediaType: 'ANIME', genre: 'SCI-FI' };
    catalogRequest(filters).flush([work], { headers: { 'X-Total-Count': '2' } });
    harness.detectChanges();

    expect(button('Previous').disabled).toBe(true);
    expect(button('Next').disabled).toBe(false);
    const detailHref = harness.routeNativeElement?.querySelector('jhi-media-card a')?.getAttribute('href') ?? '';
    expect(router.parseUrl(detailHref).queryParams).toEqual({ mediaType: 'ANIME', genre: 'SCI-FI', size: '1' });

    click('Next');
    const resultsStatus = harness.routeNativeElement?.querySelector('[role="status"]');
    expect(document.activeElement).toBe(resultsStatus);
    expect(resultsStatus?.textContent).toContain('Loading catalog');
    catalogRequest({ ...filters, page: '1' }).flush([{ ...work, id: 22, title: 'Tidal Clock' }], { headers: { 'X-Total-Count': '2' } });
    harness.detectChanges();

    expect(document.activeElement).toBe(resultsStatus);
    expect(resultsStatus?.textContent).toContain('2 works');
    expect(router.parseUrl(router.url).queryParams).toEqual({ mediaType: 'ANIME', genre: 'SCI-FI', page: '1', size: '1' });
    expect(button('Previous').disabled).toBe(false);
    expect(button('Next').disabled).toBe(true);
    expect(harness.routeNativeElement?.querySelector('jhi-media-card h2')?.textContent?.trim()).toBe('Tidal Clock');

    changeField('#catalog-type', 'BOOK', 'change');
    tick();
    catalogRequest({ ...filters, mediaType: 'BOOK' }).flush([], { headers: { 'X-Total-Count': '0' } });
    harness.detectChanges();
    expect(router.parseUrl(router.url).queryParams).toEqual({ mediaType: 'BOOK', genre: 'SCI-FI', size: '1' });
    expect(harness.routeNativeElement?.textContent).toContain('No works match your filters.');
  }));

  it('reports loading and failure and retries the current query', fakeAsync(() => {
    open('/catalog?title=Signal');
    expect(harness.routeNativeElement?.querySelector('[role="status"]')?.textContent).toContain('Loading catalog');
    const filters = { page: '0', size: '10', title: 'Signal' };
    catalogRequest(filters).flush(null, { status: 503, statusText: 'Service Unavailable' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent).toContain('The catalog could not be loaded.');

    click('Try again');
    catalogRequest(filters).flush([], { headers: { 'X-Total-Count': '0' } });
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('[role="alert"]')).toBeNull();
    expect(harness.routeNativeElement?.textContent).toContain('No works match your filters.');
  }));

  it('defaults malformed filters and pagination and distinguishes a completely empty catalog', fakeAsync(() => {
    open('/catalog?page=2147483648&size=101&mediaType=anime&releaseState=UNKNOWN&genre=UNKNOWN');
    catalogRequest({ page: '0', size: '10' }).flush([], { headers: { 'X-Total-Count': '0' } });
    harness.detectChanges();

    expect(harness.routeNativeElement?.textContent).toContain('The catalog is empty.');
  }));

  it('adds a catalog work from its card without following the detail link and updates membership', fakeAsync(() => {
    open('/catalog');
    const sharedWork = { ...work, inLibrary: false };
    catalogRequest({ page: '0', size: '10' }).flush([sharedWork]);
    harness.detectChanges();

    const card = harness.routeNativeElement!.querySelector('jhi-media-card')!;
    const add = card.querySelector('button')!;
    expect(add.textContent?.trim()).toBe('Add to my library');
    expect(add.closest('a')).toBeNull();
    expect(card.querySelector('a')?.getAttribute('href')).toBe('/catalog/21');
    harness.fixture.ngZone!.run(() => add.click());
    tick();
    harness.detectChanges();

    const request = http.expectOne({ method: 'PUT', url: 'api/library/entries/21' });
    expect(add.disabled).toBe(true);
    request.flush(
      { media: { ...sharedWork, inLibrary: true, overallRating: 8.25 }, progressState: 'TO_CONSUME' },
      { status: 201, statusText: 'Created' },
    );
    harness.detectChanges();

    expect(router.url).toBe('/catalog');
    expect(card.querySelector('button')).toBeNull();
    expect(card.textContent).toContain('In your library');
    expect(card.textContent).toContain('8.25');
  }));
});
