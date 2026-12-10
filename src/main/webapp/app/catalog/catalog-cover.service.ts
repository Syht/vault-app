import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NEVER,
  Observable,
  ReplaySubject,
  Subject,
  catchError,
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
  tap,
} from 'rxjs';

import { AccountService } from 'app/core/auth/account.service';
import { StateStorageService } from 'app/core/auth/state-storage.service';
import { ApplicationConfigService } from 'app/core/config/application-config.service';

type CoverScope = 'shared' | 'personal';
type CoverState = string | null | undefined;

interface CoverSession {
  readonly login: string;
  readonly token: string | null;
}

@Injectable({ providedIn: 'root' })
export class CatalogCoverService {
  private readonly http = inject(HttpClient);
  private readonly storage = inject(StateStorageService);
  private readonly config = inject(ApplicationConfigService);
  private readonly active = new Map<string, Observable<CoverState>>();
  private readonly personalPresence = new Map<number, boolean>();
  private readonly sessions = new ReplaySubject<CoverSession | null>(1);
  private readonly changes = new Subject<{ scope: CoverScope; mediaId: number; hasCover: boolean }>();
  private session: CoverSession | null = null;

  constructor() {
    inject(AccountService)
      .getAuthenticationState()
      .pipe(
        map(identity => (identity == null ? null : { login: identity.login, token: this.storage.getAuthenticationToken() })),
        distinctUntilChanged((first, second) => first?.login === second?.login && first?.token === second?.token),
        takeUntilDestroyed(),
      )
      .subscribe(session => {
        this.session = session;
        this.personalPresence.clear();
        this.sessions.next(session);
      });
  }

  watch(mediaId: number): Observable<string | null> {
    return this.watchScoped(mediaId, 'shared', true).pipe(map(url => url ?? null));
  }

  watchPreferred(mediaId: number, hasPersonalCover: boolean, hasSharedCover: boolean): Observable<string | null> {
    return this.watchScoped(mediaId, 'personal', hasPersonalCover).pipe(
      // Only a completed miss falls back. A pending personal request must not fetch the shared cover.
      switchMap(personal => (personal === null && hasSharedCover ? this.watch(mediaId) : of(personal ?? null))),
    );
  }

  invalidate(mediaId: number, hasCover: boolean): void {
    this.changes.next({ scope: 'shared', mediaId, hasCover });
  }

  replacePersonal(mediaId: number, cover: Blob): Observable<null> {
    return this.trackPersonalChange(
      this.http.put<null>(this.coverUrl(mediaId, 'personal'), cover, {
        headers: { 'Content-Type': cover.type },
      }),
      () => ({ mediaId, hasCover: true }),
    );
  }

  removePersonal(mediaId: number): Observable<null> {
    return this.trackPersonalChange(this.http.delete<null>(this.coverUrl(mediaId, 'personal')), () => ({ mediaId, hasCover: false }));
  }

  trackPersonalChange<T>(
    request: Observable<T>,
    result: (response: T) => { mediaId: number; hasCover: boolean } | undefined,
  ): Observable<T> {
    return defer(() => {
      const session = this.session;
      return request.pipe(
        tap(response => {
          const change = result(response);
          if (change && session && this.isCurrent(session)) {
            this.personalPresence.set(change.mediaId, change.hasCover);
            this.changes.next({ scope: 'personal', ...change });
          }
        }),
      );
    });
  }

  private watchScoped(mediaId: number, scope: CoverScope, initiallyPresent: boolean): Observable<CoverState> {
    return defer(() => {
      const key = `${scope}:${mediaId}`;
      const current = this.active.get(key);
      if (current) {
        return current;
      }

      const source = this.sessions.pipe(
        switchMap(session => {
          if (!session) {
            return of(undefined);
          }
          return this.changes.pipe(
            filter(change => change.scope === scope && change.mediaId === mediaId),
            map(change => change.hasCover),
            startWith(scope === 'personal' ? (this.personalPresence.get(mediaId) ?? initiallyPresent) : initiallyPresent),
            switchMap(present =>
              present && this.isCurrent(session) ? this.load(mediaId, scope, session).pipe(startWith(undefined)) : of(null),
            ),
          );
        }),
        finalize(() => this.active.delete(key)),
        share({ connector: () => new ReplaySubject<CoverState>(1) }),
      );
      this.active.set(key, source);
      return source;
    });
  }

  private isCurrent(session: CoverSession): boolean {
    return session === this.session && session.token === this.storage.getAuthenticationToken();
  }

  private coverUrl(mediaId: number, scope: CoverScope): string {
    const resource = scope === 'shared' ? 'api/catalog' : 'api/library/entries';
    return this.config.getEndpointFor(`${resource}/${mediaId}/cover`);
  }

  private load(mediaId: number, scope: CoverScope, session: CoverSession): Observable<string | null> {
    let url: string | null = null;
    const request = this.http.get(this.coverUrl(mediaId, scope), { responseType: 'blob' }).pipe(
      map(blob => {
        url = this.isCurrent(session) && blob.size > 0 && blob.type.startsWith('image/') ? URL.createObjectURL(blob) : null;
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
