import { DatePipe, DecimalPipe, formatNumber } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, LOCALE_ID, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faCheck, faStar } from '@fortawesome/free-solid-svg-icons';
import { Subject, catchError, combineLatest, distinctUntilChanged, map, of, startWith, switchMap, tap } from 'rxjs';

import { libraryQueryParams, readLibraryQuery } from 'app/library/library-query';
import { LibraryTrackingComponent, TrackingSummary } from 'app/library/library-tracking.component';
import { LibraryService } from 'app/library/library.service';
import { CatalogMedia, SeriesMedia } from './catalog.model';
import { catalogQueryParams, readCatalogQuery } from './catalog-query';
import { CatalogService } from './catalog.service';
import { CatalogManagementComponent } from './catalog-management.component';
import { DataSourcesComponent } from './data-sources.component';
import { ExternalMediaService } from './external-media.service';
import { MediaCoverComponent } from './media-cover.component';
import { MEDIA_TYPE_LABELS, mediaLabel } from './media-labels';

type DetailState = { status: 'loading' | 'not-found' | 'error' } | { status: 'ready'; media: CatalogMedia };

type MediaFact = {
  label: string;
  value: string | number | null | undefined;
  unit?: string;
};

const EPISODE_FORMATS: Record<NonNullable<SeriesMedia['episodeFormat']>, string> = {
  VARIABLE_LENGTH: 'Variable length',
  FIVE_MIN: '5 minutes',
  TEN_MIN: '10 minutes',
  TWENTY_MIN: '20 minutes',
  THIRTY_MIN: '30 minutes',
  FORTY_MIN: '40 minutes',
  FIFTY_MIN: '50 minutes',
};

@Component({
  standalone: true,
  selector: 'jhi-catalog-detail',
  imports: [
    DatePipe,
    DecimalPipe,
    RouterLink,
    FontAwesomeModule,
    MediaCoverComponent,
    LibraryTrackingComponent,
    CatalogManagementComponent,
    DataSourcesComponent,
  ],
  templateUrl: './catalog-detail.component.html',
  styleUrl: './catalog-detail.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class CatalogDetailComponent {
  protected readonly arrow = faArrowLeft;
  protected readonly check = faCheck;
  protected readonly star = faStar;
  protected readonly typeLabels = MEDIA_TYPE_LABELS;
  protected readonly label = mediaLabel;
  protected readonly state;
  protected readonly back;
  protected readonly sources;
  protected readonly trackingSummary = signal<TrackingSummary | null>(null);
  protected readonly mediaFacts = computed(() => {
    const state = this.state();
    if (state.status !== 'ready') {
      return [];
    }

    return factsForMedia(state.media)
      .filter(fact => fact.value != null && fact.value !== '')
      .map(fact => ({
        ...fact,
        value: typeof fact.value === 'number' ? formatNumber(fact.value, this.locale, '1.0-2') : fact.value,
      }));
  });

  private readonly route = inject(ActivatedRoute);
  private readonly catalog = inject(CatalogService);
  private readonly library = inject(LibraryService);
  private readonly external = inject(ExternalMediaService);
  private readonly locale = inject(LOCALE_ID);
  private readonly reload = new Subject<void>();

  constructor() {
    const idChanges = this.route.paramMap.pipe(
      map(params => params.get('mediaId')),
      distinctUntilChanged(),
    );
    this.state = toSignal(
      combineLatest([idChanges, this.reload.pipe(startWith(undefined))]).pipe(
        switchMap(([id]) => {
          if (id == null || !/^\d+$/.test(id)) {
            return of<DetailState>({ status: 'not-found' });
          }
          return this.library.afterPendingMutations(Number(id)).pipe(
            switchMap(() => this.catalog.get(id)),
            tap(() => this.trackingSummary.set(null)),
            map((media): DetailState => ({ status: 'ready', media })),
            startWith<DetailState>({ status: 'loading' }),
            catchError((error: unknown) =>
              of<DetailState>({ status: error instanceof HttpErrorResponse && error.status === 404 ? 'not-found' : 'error' }),
            ),
          );
        }),
      ),
      { initialValue: { status: 'loading' } as DetailState },
    );
    this.sources = toSignal(
      toObservable(this.state).pipe(
        switchMap(result =>
          result.status === 'ready'
            ? this.external.provenance(result.media.id).pipe(
                startWith([]),
                catchError(() => of([])),
              )
            : of([]),
        ),
      ),
      { initialValue: [] },
    );
    this.back = toSignal(
      this.route.queryParamMap.pipe(
        map(params =>
          params.get('from') === 'library'
            ? { path: '/library', label: 'Back to my library', queryParams: libraryQueryParams(readLibraryQuery(params)) }
            : { path: '/catalog', label: 'Back to catalog', queryParams: catalogQueryParams(readCatalogQuery(params)) },
        ),
      ),
      { initialValue: { path: '/catalog', label: 'Back to catalog', queryParams: {} } },
    );
  }

  protected retry(): void {
    this.reload.next();
  }
}

function factsForMedia(media: CatalogMedia): readonly MediaFact[] {
  switch (media.mediaType) {
    case 'anime':
      return [
        { label: 'Studio', value: media.studio },
        { label: 'Episodes', value: media.episodesCount },
        { label: 'Adapted from', value: media.adaptedFrom && mediaLabel(media.adaptedFrom) },
      ];
    case 'book':
      return [
        { label: 'Author', value: media.author },
        { label: 'Edition', value: media.edition },
        { label: 'Pages', value: media.pageCount },
      ];
    case 'comics':
      return [
        { label: 'Writer', value: media.scenarist },
        { label: 'Illustrator', value: media.illustrator },
        { label: 'Volumes', value: media.volumeCount },
        { label: 'Colorist', value: media.colorist },
        { label: 'Publisher', value: media.publisher },
      ];
    case 'film':
      return [
        { label: 'Director', value: media.director },
        { label: 'Duration', value: media.duration, unit: 'min' },
        { label: 'Box office', value: media.boxOffice },
        { label: 'Budget', value: media.budget },
        { label: 'Saga', value: media.saga },
      ];
    case 'manga':
      return [
        { label: 'Mangaka', value: media.mangaka },
        { label: 'Illustrator', value: media.illustrator },
        { label: 'Chapters', value: media.chaptersCount },
        { label: 'Volumes', value: media.volumeCount },
        { label: 'Demographic', value: media.demographic && mediaLabel(media.demographic) },
      ];
    case 'series':
      return [
        { label: 'Seasons', value: media.seasonsCount },
        { label: 'Episodes', value: media.episodesCount },
        { label: 'Showrunner', value: media.showrunner },
        { label: 'Network', value: media.network },
        { label: 'Episode format', value: media.episodeFormat && EPISODE_FORMATS[media.episodeFormat] },
      ];
  }
}
