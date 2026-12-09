import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { of } from 'rxjs';

import { fontAwesomeIcons } from 'app/config/font-awesome-icons';
import CatalogDetailComponent from './catalog-detail.component';
import { CatalogMedia } from './catalog.model';
import { ExternalMediaService } from './external-media.service';

@Component({ standalone: true, template: '<h1>Catalog</h1>' })
class CatalogDestinationComponent {}

describe('CatalogDetailComponent', () => {
  const common = { id: 21, title: 'The Signal', hasCover: false, hasPersonalCover: false, releaseState: 'COMPLETE' } as const;
  const mediaVariants: { work: CatalogMedia; label: string; details: Record<string, string> }[] = [
    {
      work: { ...common, mediaType: 'anime', studio: 'North Quay Animation', episodesCount: 12, adaptedFrom: 'ANIME_ORIGINAL' },
      label: 'Anime',
      details: { Studio: 'North Quay Animation', Episodes: '12', 'Adapted from': 'Anime Original' },
    },
    {
      work: { ...common, mediaType: 'book', author: 'Mara Venn', edition: 'Illustrated edition', pageCount: 284 },
      label: 'Book',
      details: { Author: 'Mara Venn', Edition: 'Illustrated edition', Pages: '284' },
    },
    {
      work: {
        ...common,
        mediaType: 'comics',
        scenarist: 'Oren Sable',
        illustrator: 'Ida Cortez',
        volumeCount: 3,
        colorist: 'Nina Flint',
        publisher: 'Brass River Press',
      },
      label: 'Comics',
      details: { Writer: 'Oren Sable', Illustrator: 'Ida Cortez', Volumes: '3', Colorist: 'Nina Flint', Publisher: 'Brass River Press' },
    },
    {
      work: { ...common, mediaType: 'film', director: 'Leon Vale', duration: 108, boxOffice: 9000000.5, budget: 0, saga: 'Meridian' },
      label: 'Movie',
      details: { Director: 'Leon Vale', Duration: '108 min', 'Box office': '9,000,000.5', Budget: '0', Saga: 'Meridian' },
    },
    {
      work: {
        ...common,
        mediaType: 'manga',
        mangaka: 'Nori Aster',
        illustrator: 'June Park',
        chaptersCount: 31,
        volumeCount: 5,
        demographic: 'JOSEI',
      },
      label: 'Manga',
      details: { Mangaka: 'Nori Aster', Illustrator: 'June Park', Chapters: '31', Volumes: '5', Demographic: 'Josei' },
    },
    {
      work: {
        ...common,
        mediaType: 'series',
        seasonsCount: 2,
        episodesCount: 16,
        showrunner: 'Avery Pines',
        network: 'Horizon Studio',
        episodeFormat: 'FORTY_MIN',
      },
      label: 'Series',
      details: { Seasons: '2', Episodes: '16', Showrunner: 'Avery Pines', Network: 'Horizon Studio', 'Episode format': '40 minutes' },
    },
  ];
  let http: HttpTestingController;
  const provenance = jest.fn();

  beforeEach(() => {
    provenance.mockReset().mockReturnValue(of([]));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ExternalMediaService, useValue: { provenance } },
        provideRouter([
          { path: 'catalog/:mediaId', component: CatalogDetailComponent },
          { path: 'catalog', component: CatalogDestinationComponent },
        ]),
      ],
    });
    TestBed.inject(FaIconLibrary).addIcons(...fontAwesomeIcons);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function definitionList(section: Element | null | undefined): Record<string, string> {
    return Object.fromEntries(
      Array.from(section?.querySelectorAll('dt') ?? []).map(term => {
        const definition = term.nextElementSibling?.textContent?.trim().replace(/\s+/g, ' ') ?? '';
        return [term.textContent?.trim() ?? '', definition] as const;
      }),
    );
  }

  it.each(mediaVariants)('renders the specific fields of a $label', async ({ work, label, details }) => {
    const harness = await RouterTestingHarness.create('/catalog/21');
    http.expectOne({ method: 'GET', url: 'api/catalog/21' }).flush(work);
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('.detail-type')?.textContent?.trim()).toBe(label);
    expect(definitionList(harness.routeNativeElement?.querySelector('section[aria-labelledby="detail-metadata"]'))).toEqual(details);
  });

  it('attributes imported fields and identifies historical source credit for edited fields', async () => {
    const rights = { license: 'CC-BY-SA-4.0', attribution: 'TVmaze', sourceUrl: 'https://www.tvmaze.com/shows/123' };
    provenance.mockReturnValue(
      of([
        {
          provider: 'tvmaze',
          label: 'TVmaze',
          granularity: 'WORK',
          fields: {
            genres: { ...rights, modified: false },
            title: { ...rights, modified: true },
          },
        },
      ]),
    );
    const harness = await RouterTestingHarness.create('/catalog/21');
    http.expectOne({ method: 'GET', url: 'api/catalog/21' }).flush(mediaVariants[5].work);
    harness.detectChanges();

    const sources = harness.routeNativeElement?.querySelector('[aria-label="Data sources"]');
    expect(provenance).toHaveBeenCalledWith(21);
    expect(sources?.textContent).toContain('Genres');
    expect(sources?.textContent).toContain('Source credit for edited fields: Title');
    expect(sources?.querySelector<HTMLAnchorElement>('a[aria-label="Open source at TVmaze"]')?.href).toBe(rights.sourceUrl);
    expect(sources?.querySelector<HTMLAnchorElement>('a[href*="creativecommons.org"]')).not.toBeNull();
  });

  it('renders shared metadata, formats the average to two decimals and preserves browse context', async () => {
    const context = { title: 'Signal', mediaType: 'ANIME', releaseState: 'COMPLETE', genre: 'SCI-FI', page: '2', size: '5' };
    const harness = await RouterTestingHarness.create(`/catalog/21?${new URLSearchParams(context)}`);
    expect(harness.routeNativeElement?.querySelector('[role="status"]')?.textContent).toContain('Loading work');

    const work = {
      ...common,
      mediaType: 'anime',
      description: 'A mysterious radio broadcast.',
      releaseDate: '2021-10-17',
      endDate: '2022-01-08',
      genres: ['SCI-FI', 'MYSTERY'],
      overallRating: 8.5,
      inLibrary: true,
    } satisfies CatalogMedia;
    http.expectOne({ method: 'GET', url: 'api/catalog/21' }).flush(work);
    harness.detectChanges();
    http.expectOne({ method: 'GET', url: 'api/library/entries/21' }).flush({ media: work, progressState: 'TO_CONSUME' });
    harness.detectChanges();

    const page = harness.routeNativeElement!;
    expect(page.querySelector('h1')?.textContent?.trim()).toBe(common.title);
    expect(definitionList(page.querySelector('.detail-summary'))).toEqual({
      'Release status': 'Complete',
      'Shared average': '8.50 / 10',
      'Library status': 'In your library',
    });
    expect(page.querySelector('section[aria-labelledby="detail-description"] p')?.textContent?.trim()).toBe(
      'A mysterious radio broadcast.',
    );
    expect(Array.from(page.querySelectorAll('time'), date => date.getAttribute('datetime'))).toEqual(['2021-10-17', '2022-01-08']);
    expect(
      Array.from(page.querySelectorAll('[aria-labelledby="detail-genres"] li'), genre => genre.textContent?.trim().toLowerCase()),
    ).toEqual(['sci-fi', 'mystery']);
    const router = TestBed.inject(Router);
    const back = router.parseUrl(page.querySelector('a')!.getAttribute('href')!);
    expect(back.root.children['primary'].segments.map(segment => segment.path)).toEqual(['catalog']);
    expect(back.queryParams).toEqual(context);
  });

  it('omits absent optional sections and distinguishes an unrated work outside the current library', async () => {
    const harness = await RouterTestingHarness.create('/catalog/21');
    http.expectOne({ method: 'GET', url: 'api/catalog/21' }).flush({
      ...common,
      mediaType: 'anime',
      description: null,
      genres: [],
      studio: '',
      episodesCount: null,
      inLibrary: false,
    } satisfies CatalogMedia);
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('section[aria-labelledby="detail-description"]')).toBeNull();
    expect(harness.routeNativeElement?.querySelector('section[aria-labelledby="detail-metadata"]')).toBeNull();
    expect(definitionList(harness.routeNativeElement?.querySelector('.detail-summary'))).toEqual({
      'Release status': 'Complete',
      'Shared average': 'No ratings yet',
      'Library status': 'Not in your library',
    });
  });

  it('shows a dedicated state for a missing work and retains the back link', async () => {
    const harness = await RouterTestingHarness.create('/catalog/404?mediaType=ANIME');
    http.expectOne({ method: 'GET', url: 'api/catalog/404' }).flush(null, { status: 404, statusText: 'Not Found' });
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('[role="status"]')?.textContent).toContain('This work could not be found.');
    expect(harness.routeNativeElement?.querySelector('a')?.getAttribute('href')).toBe('/catalog?mediaType=ANIME');
    expect(harness.routeNativeElement?.querySelector('button')).toBeNull();
  });

  it('offers retry on a transient error and renders the retrieved work after retry', async () => {
    const harness = await RouterTestingHarness.create('/catalog/21');
    http.expectOne({ method: 'GET', url: 'api/catalog/21' }).flush(null, { status: 503, statusText: 'Service Unavailable' });
    harness.detectChanges();

    const page = harness.routeNativeElement!;
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('This work could not be loaded.');
    page.querySelector('button')!.click();
    http.expectOne({ method: 'GET', url: 'api/catalog/21' }).flush(mediaVariants[0].work);
    harness.detectChanges();

    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(page.querySelector('h1')?.textContent?.trim()).toBe(common.title);
  });

  it('cancels a catalog deletion, handles a referenced conflict, and returns with the original filters after success', async () => {
    const harness = await RouterTestingHarness.create('/catalog/21?mediaType=ANIME');
    http.expectOne({ method: 'GET', url: 'api/catalog/21' }).flush(mediaVariants[0].work);
    harness.detectChanges();

    function clickManagementButton(label: string): void {
      const button = Array.from(harness.routeNativeElement?.querySelectorAll('jhi-catalog-management button') ?? []).find(
        element => element.textContent?.trim() === label,
      ) as HTMLButtonElement | undefined;
      if (!button) {
        throw new Error(`Missing management action "${label}"`);
      }
      button.click();
      harness.detectChanges();
    }

    clickManagementButton('Delete from catalog');
    clickManagementButton('Cancel');
    http.expectNone(request => request.method === 'DELETE');

    clickManagementButton('Delete from catalog');
    clickManagementButton('Confirm catalog deletion');
    http
      .expectOne({ method: 'DELETE', url: 'api/catalog/21' })
      .flush({ message: 'error.catalog.referenced' }, { status: 409, statusText: 'Conflict' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent).toMatch(/while a personal library contains it/i);
    expect(TestBed.inject(Router).url).toBe('/catalog/21?mediaType=ANIME');

    clickManagementButton('Confirm catalog deletion');
    http.expectOne({ method: 'DELETE', url: 'api/catalog/21' }).flush(null, { status: 204, statusText: 'No Content' });
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/catalog?mediaType=ANIME');
  });

  it('disables catalog deletion when the work belongs to the current library', async () => {
    const harness = await RouterTestingHarness.create('/catalog/21');
    http.expectOne({ method: 'GET', url: 'api/catalog/21' }).flush({ ...mediaVariants[0].work, inLibrary: true });
    harness.detectChanges();
    http.expectOne({ method: 'GET', url: 'api/library/entries/21' }).flush({
      media: { ...mediaVariants[0].work, inLibrary: true },
      progressState: 'IN_PROGRESS',
    });
    harness.detectChanges();

    const management = harness.routeNativeElement?.querySelector('jhi-catalog-management');
    const button = Array.from(management?.querySelectorAll('button') ?? []).find(
      element => element.textContent?.trim() === 'Delete from catalog',
    );
    expect(button?.disabled).toBe(true);
    expect(management?.textContent).toMatch(/(?:in|from|to) your library/i);
    button?.click();
    expect(management?.textContent).not.toContain('Confirm catalog deletion');
    http.expectNone(request => request.method === 'DELETE');
  });
});
