import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faArrowRight, faList, faSearch, faTableCellsLarge } from '@fortawesome/free-solid-svg-icons';
import { Subject, catchError, combineLatest, debounceTime, distinctUntilChanged, filter, map, merge, of, startWith, switchMap } from 'rxjs';

import { MEDIA_TYPES, MediaType } from 'app/config/media-types';
import { CatalogPage, CatalogQuery, MEDIA_GENRES, MediaGenre, RELEASE_STATES, ReleaseState } from './catalog.model';
import { canRequestCatalogPage, catalogQueryParams, readCatalogQuery, sameCatalogQuery } from './catalog-query';
import { CatalogService } from './catalog.service';
import { CatalogView, MediaCardComponent } from './media-card.component';
import { mediaLabel } from './media-labels';

const VIEW_STORAGE_KEY = 'vault.catalog.view';

type CatalogState = { status: 'loading' | 'error' } | { status: 'ready'; page: CatalogPage };

@Component({
  standalone: true,
  selector: 'jhi-catalog',
  imports: [ReactiveFormsModule, FontAwesomeModule, MediaCardComponent],
  templateUrl: './catalog.component.html',
  styleUrl: './catalog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class CatalogComponent {
  protected readonly mediaTypes = MEDIA_TYPES;
  protected readonly releaseStates = RELEASE_STATES;
  protected readonly genres = MEDIA_GENRES;
  protected readonly label = mediaLabel;
  protected readonly searchIcon = faSearch;
  protected readonly gridIcon = faTableCellsLarge;
  protected readonly listIcon = faList;
  protected readonly previousIcon = faArrowLeft;
  protected readonly nextIcon = faArrowRight;
  protected readonly filters = new FormGroup({
    title: new FormControl('', { nonNullable: true }),
    mediaType: new FormControl<MediaType | ''>('', { nonNullable: true }),
    releaseState: new FormControl<ReleaseState | ''>('', { nonNullable: true }),
    genre: new FormControl<MediaGenre | ''>('', { nonNullable: true }),
  });
  protected readonly view = signal<CatalogView>('grid');
  protected readonly resultState;
  protected readonly query;
  protected readonly detailQueryParams = computed(() => catalogQueryParams(this.query()));
  protected readonly pageCount = computed(() => {
    const state = this.resultState();
    return state.status === 'ready' ? Math.ceil(state.page.totalCount / this.query().size) : 0;
  });
  protected readonly hasNextPage = computed(() => {
    const { page, size } = this.query();
    return page + 1 < this.pageCount() && canRequestCatalogPage(page + 1, size);
  });

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly catalog = inject(CatalogService);
  private readonly browser = inject(DOCUMENT).defaultView;
  private readonly reload = new Subject<void>();
  private readonly navigationOrigin = {};

  constructor() {
    this.view.set(this.readView());

    const queries = this.route.queryParamMap.pipe(map(readCatalogQuery), distinctUntilChanged(sameCatalogQuery));
    this.query = toSignal(queries, { initialValue: readCatalogQuery(this.route.snapshot.queryParamMap) });
    this.resultState = toSignal(
      combineLatest([queries, this.reload.pipe(startWith(undefined))]).pipe(
        switchMap(([query]) =>
          this.catalog.list(query).pipe(
            map((page): CatalogState => ({ status: 'ready', page })),
            startWith<CatalogState>({ status: 'loading' }),
            catchError(() => of<CatalogState>({ status: 'error' })),
          ),
        ),
      ),
      { initialValue: { status: 'loading' } as CatalogState },
    );

    const { title, mediaType, releaseState, genre } = this.filters.controls;
    queries.pipe(takeUntilDestroyed()).subscribe(query => {
      this.filters.patchValue(
        { mediaType: query.mediaType ?? '', releaseState: query.releaseState ?? '', genre: query.genre ?? '' },
        { emitEvent: false },
      );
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
      .subscribe(value => this.applyFilters(value));

    merge(mediaType.valueChanges, releaseState.valueChanges, genre.valueChanges)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.applyFilters(this.query().title));
  }

  protected changeView(view: CatalogView): void {
    this.view.set(view);
    try {
      this.browser?.localStorage.setItem(VIEW_STORAGE_KEY, view);
    } catch {
      // The selected view remains available until navigation if storage is blocked.
    }
  }

  protected clearFilters(): void {
    this.filters.reset(undefined, { emitEvent: false });
    this.applyFilters('');
  }

  protected goToPage(page: number, resultsStatus: HTMLElement): void {
    resultsStatus.focus();
    this.navigate({ ...this.query(), page });
  }

  protected retry(): void {
    this.reload.next();
  }

  private applyFilters(title: string): void {
    const { mediaType, releaseState, genre } = this.filters.getRawValue();
    this.navigate({
      ...this.query(),
      title,
      mediaType: mediaType || null,
      releaseState: releaseState || null,
      genre: genre || null,
      page: 0,
    });
  }

  private navigate(query: CatalogQuery): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: catalogQueryParams(query), info: this.navigationOrigin });
  }

  private readView(): CatalogView {
    try {
      return this.browser?.localStorage.getItem(VIEW_STORAGE_KEY) === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  }
}
