import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, ReplaySubject, Subject, catchError, concatAll, defer, finalize, forkJoin, map, of, tap } from 'rxjs';

import { CatalogCoverService } from 'app/catalog/catalog-cover.service';
import { LibraryMediaWrite } from 'app/catalog/catalog.model';
import { TOTAL_COUNT_RESPONSE_HEADER } from 'app/config/pagination.constants';
import { StateStorageService } from 'app/core/auth/state-storage.service';
import { ApplicationConfigService } from 'app/core/config/application-config.service';
import { LibraryEntry, LibraryPage, LibraryQuery, LibrarySummary, ProgressPosition, ProgressState } from './library.model';

interface MutationQueue {
  readonly tasks: Subject<Observable<unknown>>;
  readonly idle: ReplaySubject<null>;
  pending: number;
}

@Injectable({ providedIn: 'root' })
export class LibraryService {
  private readonly http = inject(HttpClient);
  private readonly storage = inject(StateStorageService);
  private readonly covers = inject(CatalogCoverService);
  private readonly libraryEndpoint = inject(ApplicationConfigService).getEndpointFor('api/library');
  private readonly endpoint = `${this.libraryEndpoint}/entries`;
  private readonly queues = new Map<number, MutationQueue>();

  enqueueMutation<T>(mediaId: number, request: () => Observable<T>): Observable<T> {
    const token = this.storage.getAuthenticationToken();
    const result = new ReplaySubject<T>(1);
    const queue = this.queues.get(mediaId) ?? this.createQueue(mediaId);
    queue.pending++;
    queue.tasks.next(
      defer(() => {
        if (this.storage.getAuthenticationToken() !== token) {
          throw new Error('The active session has changed');
        }
        return request();
      }).pipe(
        tap({ next: value => result.next(value), complete: () => result.complete() }),
        catchError(error => {
          result.error(error);
          return EMPTY;
        }),
        finalize(() => {
          queue.pending--;
          if (queue.pending === 0) {
            this.queues.delete(mediaId);
            queue.tasks.complete();
            queue.idle.next(null);
            queue.idle.complete();
          }
        }),
      ),
    );
    return result.asObservable();
  }

  afterPendingMutations(mediaId?: number): Observable<unknown> {
    if (mediaId != null) {
      return this.queues.get(mediaId)?.idle ?? of(null);
    }
    return this.queues.size ? forkJoin(Array.from(this.queues.values(), queue => queue.idle)) : of(null);
  }

  list(query: LibraryQuery): Observable<LibraryPage> {
    let params = new HttpParams().set('page', query.page).set('size', query.size);
    const filters = { title: query.title, mediaType: query.mediaType, progressState: query.progressState };
    for (const [name, value] of Object.entries(filters)) {
      if (value) {
        params = params.set(name, value);
      }
    }

    return this.http.get<LibraryEntry[]>(this.endpoint, { params, observe: 'response' }).pipe(
      map(response => {
        const entries = response.body ?? [];
        const total = response.headers.get(TOTAL_COUNT_RESPONSE_HEADER);
        return { entries, totalCount: total != null && /^\d+$/.test(total) ? Number(total) : entries.length };
      }),
    );
  }

  get(mediaId: number): Observable<LibraryEntry> {
    return this.http.get<LibraryEntry>(this.entryUrl(mediaId));
  }

  summary(): Observable<LibrarySummary> {
    return this.http.get<LibrarySummary>(`${this.libraryEndpoint}/summary`);
  }

  add(mediaId: number): Observable<LibraryEntry> {
    return this.http.put<LibraryEntry>(this.entryUrl(mediaId), null);
  }

  createOrReuse(media: LibraryMediaWrite): Observable<HttpResponse<LibraryEntry>> {
    const request = this.http.post<LibraryEntry>(this.endpoint, media, { observe: 'response' });
    return this.covers.trackPersonalChange(request, response =>
      response.body && media.personalCoverImage
        ? { mediaId: response.body.media.id, hasCover: response.body.media.hasPersonalCover }
        : undefined,
    );
  }

  remove(mediaId: number): Observable<null> {
    return this.covers.trackPersonalChange(this.http.delete<null>(this.entryUrl(mediaId)), () => ({ mediaId, hasCover: false }));
  }

  updateProgressState(mediaId: number, progressState: ProgressState): Observable<LibraryEntry> {
    return this.http.put<LibraryEntry>(`${this.entryUrl(mediaId)}/progress-state`, { progressState });
  }

  updateProgress(mediaId: number, progress: ProgressPosition): Observable<LibraryEntry> {
    return this.http.put<LibraryEntry>(`${this.entryUrl(mediaId)}/progress`, progress);
  }

  clearProgress(mediaId: number): Observable<null> {
    return this.http.delete<null>(`${this.entryUrl(mediaId)}/progress`);
  }

  updateRating(mediaId: number, personalRating: number): Observable<LibraryEntry> {
    return this.http.put<LibraryEntry>(`${this.entryUrl(mediaId)}/rating`, { personalRating });
  }

  clearRating(mediaId: number): Observable<null> {
    return this.http.delete<null>(`${this.entryUrl(mediaId)}/rating`);
  }

  private entryUrl(mediaId: number): string {
    return `${this.endpoint}/${mediaId}`;
  }

  private createQueue(mediaId: number): MutationQueue {
    const queue: MutationQueue = { tasks: new Subject(), idle: new ReplaySubject(1), pending: 0 };
    this.queues.set(mediaId, queue);
    queue.tasks.pipe(concatAll()).subscribe();
    return queue;
  }
}
