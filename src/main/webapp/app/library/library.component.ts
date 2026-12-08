import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faSearch } from '@fortawesome/free-solid-svg-icons';
import { Subject, catchError, combineLatest, debounceTime, distinctUntilChanged, filter, map, of, startWith, switchMap } from 'rxjs';

import { BrowseResultsComponent } from 'app/catalog/browse-results.component';
import { CatalogView, MediaCardComponent } from 'app/catalog/media-card.component';
import { MEDIA_TYPES, MediaType } from 'app/config/media-types';
import { LibraryPage, LibraryQuery, PROGRESS_STATE_LABELS, PROGRESS_STATES, ProgressState } from './library.model';
import { libraryQueryParams, readLibraryQuery, sameLibraryQuery } from './library-query';
import { LibraryService } from './library.service';

const VIEW_STORAGE_KEY = 'vault.library.view';

type LibraryState = { status: 'loading' | 'error' } | { status: 'ready'; page: LibraryPage };

@Component({
  standalone: true,
  selector: 'jhi-library',
  imports: [ReactiveFormsModule, FontAwesomeModule, RouterLink, BrowseResultsComponent, MediaCardComponent],
  templateUrl: './library.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class LibraryComponent {
  protected readonly mediaTypes = MEDIA_TYPES;
  protected readonly progressStates = PROGRESS_STATES;
  protected readonly stateLabels = PROGRESS_STATE_LABELS;
  protected readonly searchIcon = faSearch;
  protected readonly filters = new FormGroup({
    title: new FormControl('', { nonNullable: true }),
    mediaType: new FormControl<MediaType | ''>('', { nonNullable: true }),
  });
  protected readonly view = signal<CatalogView>('grid');
  protected readonly resultState;
  protected readonly query;
  protected readonly detailQueryParams = computed(() => ({ ...libraryQueryParams(this.query()), from: 'library' }));

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly library = inject(LibraryService);
  private readonly browser = inject(DOCUMENT).defaultView;
  private readonly reload = new Subject<void>();
  private readonly navigationOrigin = {};

  constructor() {
    try {
      if (this.browser?.localStorage.getItem(VIEW_STORAGE_KEY) === 'list') {
        this.view.set('list');
      }
    } catch {
      // The default view is available if storage is blocked.
    }

    const queries = this.route.queryParamMap.pipe(map(readLibraryQuery), distinctUntilChanged(sameLibraryQuery));
    this.query = toSignal(queries, { initialValue: readLibraryQuery(this.route.snapshot.queryParamMap) });
    this.resultState = toSignal(
      combineLatest([queries, this.reload.pipe(startWith(undefined))]).pipe(
        switchMap(([query]) =>
          this.library.afterPendingMutations().pipe(
            switchMap(() => this.library.list(query)),
            map((page): LibraryState => ({ status: 'ready', page })),
            startWith<LibraryState>({ status: 'loading' }),
            catchError(() => of<LibraryState>({ status: 'error' })),
          ),
        ),
      ),
      { initialValue: { status: 'loading' } as LibraryState },
    );

    const { title, mediaType } = this.filters.controls;
    queries.pipe(takeUntilDestroyed()).subscribe(query => {
      mediaType.setValue(query.mediaType ?? '', { emitEvent: false });
      if (this.router.getCurrentNavigation()?.extras.info !== this.navigationOrigin) {
        title.setValue(query.title, { emitEvent: false });
      }
    });

    title.valueChanges
      .pipe(
        debounceTime(300),
        filter(value => value === title.value),
        map(value => value.trim()),
        filter(value => value !== this.query().title),
        takeUntilDestroyed(),
      )
      .subscribe(value => this.navigate({ ...this.query(), title: value, page: 0 }));

    mediaType.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(value => this.navigate({ ...this.query(), title: title.value.trim(), mediaType: value || null, page: 0 }));
  }

  protected selectStatus(progressState: ProgressState | null): void {
    this.navigate({ ...this.query(), title: this.filters.controls.title.value.trim(), progressState, page: 0 });
  }

  protected changeView(view: CatalogView): void {
    this.view.set(view);
    try {
      this.browser?.localStorage.setItem(VIEW_STORAGE_KEY, view);
    } catch {
      // The selected view remains available until navigation if storage is blocked.
    }
  }

  protected goToPage(page: number): void {
    this.navigate({ ...this.query(), page });
  }

  protected retry(): void {
    this.reload.next();
  }

  private navigate(query: LibraryQuery): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: libraryQueryParams(query), info: this.navigationOrigin });
  }
}
