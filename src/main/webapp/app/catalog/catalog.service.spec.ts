import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { ApplicationConfigService } from 'app/core/config/application-config.service';
import { CatalogMedia, CatalogQuery } from './catalog.model';
import { CatalogService } from './catalog.service';

describe('CatalogService', () => {
  const endpoint = '/vault/api/catalog';
  const defaultQuery: CatalogQuery = { page: 0, size: 10, title: '', mediaType: null, releaseState: null, genre: null };
  const work: CatalogMedia = {
    id: 21,
    mediaType: 'anime',
    title: 'The Signal',
    hasCover: false,
    hasPersonalCover: false,
    releaseState: 'ONGOING',
    overallRating: 8.5,
  };
  let service: CatalogService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(ApplicationConfigService).setEndpointPrefix('/vault/');
    service = TestBed.inject(CatalogService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends pagination and all supplied filters and reads the total count header', async () => {
    const result = firstValueFrom(
      service.list({ page: 2, size: 5, title: 'Écho & Tide', mediaType: 'ANIME', releaseState: 'ONGOING', genre: 'SCI-FI' }),
    );

    const request = http.expectOne(req => req.method === 'GET' && req.url === endpoint);
    const params = new URL(request.request.urlWithParams, 'https://vault.example.invalid').searchParams;
    expect(Object.fromEntries(params)).toEqual({
      page: '2',
      size: '5',
      title: 'Écho & Tide',
      mediaType: 'ANIME',
      releaseState: 'ONGOING',
      genre: 'SCI-FI',
    });
    request.flush([work], { headers: { 'X-Total-Count': '41' } });

    await expect(result).resolves.toEqual({ works: [work], totalCount: 41 });
  });

  it('omits empty filters and treats an empty result as an empty page', async () => {
    const result = firstValueFrom(service.list(defaultQuery));

    http.expectOne({ method: 'GET', url: `${endpoint}?page=0&size=10` }).flush([], { headers: { 'X-Total-Count': '0' } });

    await expect(result).resolves.toEqual({ works: [], totalCount: 0 });
  });

  it.each([undefined, 'NaN'])('uses the returned page length when the server count is %s', async total => {
    const result = firstValueFrom(service.list(defaultQuery));

    http.expectOne({ method: 'GET', url: `${endpoint}?page=0&size=10` }).flush([work], {
      headers: total === undefined ? {} : { 'X-Total-Count': total },
    });

    await expect(result).resolves.toEqual({ works: [work], totalCount: 1 });
  });

  it('loads one work from its catalog detail endpoint', async () => {
    const result = firstValueFrom(service.get('21'));

    http.expectOne({ method: 'GET', url: `${endpoint}/21` }).flush(work);

    await expect(result).resolves.toEqual(work);
  });

  it('preserves the status of an absent work for the detail view', async () => {
    const result = firstValueFrom(service.get('999'));

    http.expectOne({ method: 'GET', url: `${endpoint}/999` }).flush(null, { status: 404, statusText: 'Not Found' });

    await expect(result).rejects.toEqual(expect.objectContaining<Partial<HttpErrorResponse>>({ status: 404 }));
  });
});
