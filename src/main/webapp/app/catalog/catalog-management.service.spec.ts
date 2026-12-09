import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { ApplicationConfigService } from 'app/core/config/application-config.service';
import { LibraryService } from 'app/library/library.service';
import { CatalogMedia } from './catalog.model';
import { CatalogService } from './catalog.service';

describe('Catalog management API clients', () => {
  const common = { title: 'The Signal', releaseState: 'ONGOING', genres: ['SCI-FI', 'MYSTERY'] } as const;
  const variants = [
    { ...common, mediaType: 'anime', studio: 'North Quay Animation', episodesCount: 12, adaptedFrom: 'ANIME_ORIGINAL' },
    { ...common, mediaType: 'book', author: 'Mara Venn', pageCount: 284 },
    { ...common, mediaType: 'comics', scenarist: 'Oren Sable', volumeCount: 3 },
    { ...common, mediaType: 'film', director: 'Leon Vale', duration: 108, budget: 0 },
    { ...common, mediaType: 'manga', mangaka: 'Nori Aster', chaptersCount: 31, demographic: 'JOSEI' },
    { ...common, mediaType: 'series', seasonsCount: 2, episodesCount: 16, episodeFormat: 'FORTY_MIN' },
  ] as const;
  const catalogEndpoint = '/vault/api/catalog/21';
  const libraryEndpoint = '/vault/api/library/entries';
  let catalog: CatalogService;
  let library: LibraryService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(ApplicationConfigService).setEndpointPrefix('/vault/');
    catalog = TestBed.inject(CatalogService);
    library = TestBed.inject(LibraryService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it.each(variants)('creates a $mediaType and its library entry in one request', async payload => {
    const result = firstValueFrom(library.createOrReuse(payload));
    const request = http.expectOne({ method: 'POST', url: libraryEndpoint });
    expect(request.request.body).toEqual(payload);
    const entry = { media: { id: 21, ...payload, inLibrary: true, hasCover: false, hasPersonalCover: false }, progressState: 'TO_CONSUME' };
    request.flush(entry, { status: 201, statusText: 'Created', headers: { 'X-Catalog-Work-Created': 'true' } });

    await expect(result).resolves.toMatchObject({ status: 201, body: entry });
    expect((await result).headers.get('X-Catalog-Work-Created')).toBe('true');
  });

  it.each([200, 201])('keeps canonical metadata and the reuse header when the entry status is %i', async status => {
    const payload = variants[1];
    const result = firstValueFrom(library.createOrReuse(payload));
    const entry = {
      media: { id: 21, ...payload, author: 'Canonical author', inLibrary: true, hasCover: false, hasPersonalCover: false },
      progressState: 'IN_PROGRESS',
      page: 124,
    };
    http.expectOne({ method: 'POST', url: libraryEndpoint }).flush(entry, {
      status,
      statusText: status === 201 ? 'Created' : 'OK',
      headers: { 'X-Catalog-Work-Created': 'false' },
    });

    await expect(result).resolves.toMatchObject({ status, body: entry });
    expect((await result).headers.get('X-Catalog-Work-Created')).toBe('false');
  });

  it('uses a replacement PUT that preserves the media type and sends the selected genres', async () => {
    const payload = { ...variants[1], title: 'Revised title', genres: [], releaseDate: null };
    const result = firstValueFrom(catalog.replace('21', { ...payload, coverAction: 'KEEP' }));
    const request = http.expectOne({ method: 'PUT', url: catalogEndpoint });
    expect(request.request.body).toEqual({ ...payload, coverAction: 'KEEP' });
    const replaced: CatalogMedia = { ...payload, id: 21, overallRating: 9.5, hasCover: true, hasPersonalCover: false };
    request.flush(replaced);

    await expect(result).resolves.toEqual(replaced);
  });

  it('preserves the catalog duplicate error on replacement', async () => {
    const result = firstValueFrom(catalog.replace('21', { ...variants[1], coverAction: 'KEEP' }));
    http
      .expectOne({ method: 'PUT', url: catalogEndpoint })
      .flush({ message: 'error.catalog.duplicate' }, { status: 409, statusText: 'Conflict' });

    await expect(result).rejects.toMatchObject<Partial<HttpErrorResponse>>({
      status: 409,
      error: { message: 'error.catalog.duplicate' },
    });
  });

  it('uses the catalog endpoint for explicit deletion and preserves the referenced conflict', async () => {
    const result = firstValueFrom(catalog.delete('21'));
    http
      .expectOne({ method: 'DELETE', url: catalogEndpoint })
      .flush({ message: 'error.catalog.referenced' }, { status: 409, statusText: 'Conflict' });

    await expect(result).rejects.toMatchObject<Partial<HttpErrorResponse>>({
      status: 409,
      error: { message: 'error.catalog.referenced' },
    });
  });

  it('accepts a successful catalog deletion without a response body', async () => {
    const result = firstValueFrom(catalog.delete('21'));
    http.expectOne({ method: 'DELETE', url: catalogEndpoint }).flush(null, { status: 204, statusText: 'No Content' });

    await expect(result).resolves.toBeNull();
  });
});
