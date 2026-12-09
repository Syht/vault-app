import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  NEVER,
  Observable,
  ReplaySubject,
  Subject,
  catchError,
  combineLatest,
  concat,
  defer,
  distinctUntilChanged,
  filter,
  finalize,
  map,
  of,
  share,
  startWith,
  switchMap,
} from 'rxjs';

import { AccountService } from 'app/core/auth/account.service';
import { ApplicationConfigService } from 'app/core/config/application-config.service';

@Injectable({ providedIn: 'root' })
export class CatalogCoverService {
  private readonly http = inject(HttpClient);
  private readonly accounts = inject(AccountService);
  private readonly endpoint = inject(ApplicationConfigService).getEndpointFor('api/catalog');
  private readonly active = new Map<number, Observable<string | null>>();
  private readonly changes = new Subject<{ mediaId: number; hasCover: boolean }>();

  watch(mediaId: number): Observable<string | null> {
    return defer(() => {
      const current = this.active.get(mediaId);
      if (current) {
        return current;
      }

      const account = this.accounts.getAuthenticationState().pipe(
        map(identity => identity?.login ?? null),
        distinctUntilChanged(),
      );
      const hasCover = this.changes.pipe(
        filter(change => change.mediaId === mediaId),
        map(change => change.hasCover),
        startWith(true),
      );
      const source = combineLatest([account, hasCover]).pipe(
        switchMap(([login, present]) => (login != null && present ? this.load(mediaId).pipe(startWith(null)) : of(null))),
        finalize(() => this.active.delete(mediaId)),
        share({ connector: () => new ReplaySubject<string | null>(1) }),
      );
      this.active.set(mediaId, source);
      return source;
    });
  }

  invalidate(mediaId: number, hasCover: boolean): void {
    this.changes.next({ mediaId, hasCover });
  }

  private load(mediaId: number): Observable<string | null> {
    let url: string | null = null;
    const request = this.http.get(`${this.endpoint}/${mediaId}/cover`, { responseType: 'blob' }).pipe(
      map(blob => {
        url = blob.size > 0 && blob.type.startsWith('image/') ? URL.createObjectURL(blob) : null;
        return url;
      }),
      catchError(() => of(null)),
    );
    // Keep ownership of the URL until the last viewer leaves or the cover changes.
    return concat(request, NEVER).pipe(
      finalize(() => {
        if (url != null) {
          URL.revokeObjectURL(url);
        }
      }),
    );
  }
}
