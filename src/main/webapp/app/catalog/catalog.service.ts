import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { TOTAL_COUNT_RESPONSE_HEADER } from 'app/config/pagination.constants';
import { ApplicationConfigService } from 'app/core/config/application-config.service';
import { CatalogMedia, CatalogMediaWrite, CatalogPage, CatalogQuery } from './catalog.model';

@Injectable({ providedIn: 'root' })
export class CatalogService {
  private readonly http = inject(HttpClient);
  private readonly endpoint = inject(ApplicationConfigService).getEndpointFor('api/catalog');

  list(query: CatalogQuery): Observable<CatalogPage> {
    let params = new HttpParams().set('page', query.page).set('size', query.size);
    const filters = { title: query.title, mediaType: query.mediaType, releaseState: query.releaseState, genre: query.genre };
    for (const [name, value] of Object.entries(filters)) {
      if (value) {
        params = params.set(name, value);
      }
    }

    return this.http.get<CatalogMedia[]>(this.endpoint, { params, observe: 'response' }).pipe(
      map(response => {
        const works = response.body ?? [];
        const total = response.headers.get(TOTAL_COUNT_RESPONSE_HEADER);
        return { works, totalCount: total != null && /^\d+$/.test(total) ? Number(total) : works.length };
      }),
    );
  }

  get(mediaId: string): Observable<CatalogMedia> {
    return this.http.get<CatalogMedia>(`${this.endpoint}/${encodeURIComponent(mediaId)}`);
  }

  replace(mediaId: string, media: CatalogMediaWrite): Observable<CatalogMedia> {
    return this.http.put<CatalogMedia>(`${this.endpoint}/${encodeURIComponent(mediaId)}`, media);
  }

  delete(mediaId: string): Observable<null> {
    return this.http.delete<null>(`${this.endpoint}/${encodeURIComponent(mediaId)}`);
  }
}
