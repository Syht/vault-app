import { combineLatest, Subscription } from 'rxjs';
import {
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  afterNextRender,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, NavigationStart, Router, RouterLink } from '@angular/router';
import type {
  CatalogPage,
  CoverScope,
  LibraryCreationCover,
  LibraryAddResult,
  CatalogQuery,
  ConsumptionStatus,
  TrackingChange,
  Media,
  MediaDetails,
  MediaInput,
  MediaType,
  ReleaseState,
  EpisodeFormat,
  AdaptedFrom,
  Demographic,
  ExternalPreview,
  ExternalFieldCode,
  ExternalReconfirmationReason,
  ExternalReference,
  ExternalSource,
} from '../native/generated/contracts';
import { NativeClient } from '../native/native-client';
import { PendingIndicator } from '../pending-indicator';
import { CoverEditor } from './cover-editor';
import { MediaPortrait } from './media-portrait';
import { CatalogClient } from './catalog-client';
import { LibraryTracking } from './library-tracking';
import { RatingSummary } from './rating-summary';
import { consumptionLabels, consumptionStatuses, progressLabel } from './tracking-display';
import { CatalogLayoutPreference } from './catalog-layout-preference';
import { externalFieldLabels, offeredValues, providerLabels } from './external-display';
import { discoveryError } from './external-feedback';
import { mediaLabel, primaryMetadata } from './media-display';
import { ExternalReview, WorkDiscovery } from './work-discovery';
import { WorkSources } from './work-sources';

type Field = {
  key: string;
  label: string;
  kind?: 'integer' | 'decimal' | 'enum';
  options?: readonly string[];
};
type ReviewChange = { label: string; before: string | null; after: string | null };
type ReviewRenewal = {
  reason: ExternalReconfirmationReason;
  changes: ReviewChange[];
  sources: { before: ExternalSource[]; after: ExternalSource[] } | null;
};
const types: MediaType[] = ['BOOK', 'FILM', 'SERIES', 'ANIME', 'MANGA', 'COMICS'];
const states: ReleaseState[] = ['UPCOMING', 'ONGOING', 'HIATUS', 'COMPLETE', 'CANCELED'];
const fields: Record<MediaType, Field[]> = {
  BOOK: [
    { key: 'author', label: 'Author' },
    { key: 'edition', label: 'Edition' },
    { key: 'page_count', label: 'Pages', kind: 'integer' },
  ],
  FILM: [
    { key: 'director', label: 'Director' },
    { key: 'duration', label: 'Duration (minutes)', kind: 'integer' },
    { key: 'box_office', label: 'Box office', kind: 'decimal' },
    { key: 'budget', label: 'Budget', kind: 'decimal' },
    { key: 'saga', label: 'Saga' },
  ],
  SERIES: [
    { key: 'seasons_count', label: 'Seasons', kind: 'integer' },
    { key: 'episodes_count', label: 'Episodes', kind: 'integer' },
    { key: 'showrunner', label: 'Showrunner' },
    { key: 'network', label: 'Network' },
    {
      key: 'episode_format',
      label: 'Episode format',
      kind: 'enum',
      options: [
        'VARIABLE_LENGTH',
        'FIVE_MIN',
        'TEN_MIN',
        'TWENTY_MIN',
        'THIRTY_MIN',
        'FORTY_MIN',
        'FIFTY_MIN',
      ],
    },
  ],
  ANIME: [
    { key: 'studio', label: 'Studio' },
    { key: 'episodes_count', label: 'Episodes', kind: 'integer' },
    {
      key: 'adapted_from',
      label: 'Adapted from',
      kind: 'enum',
      options: [
        'MANGA',
        'LIGHT_NOVEL',
        'VISUAL_NOVEL',
        'VIDEO_GAME',
        'WEBTOON',
        'ANIME_ORIGINAL',
        'DRAMA',
      ],
    },
  ],
  MANGA: [
    { key: 'mangaka', label: 'Mangaka' },
    { key: 'illustrator', label: 'Illustrator' },
    { key: 'chapters_count', label: 'Chapters', kind: 'integer' },
    { key: 'volume_count', label: 'Volumes', kind: 'integer' },
    {
      key: 'demographic',
      label: 'Demographic',
      kind: 'enum',
      options: ['SHONEN', 'SEINEN', 'SHOJO', 'JOSEI'],
    },
  ],
  COMICS: [
    { key: 'scenarist', label: 'Scenarist' },
    { key: 'volume_count', label: 'Volumes', kind: 'integer' },
    { key: 'illustrator', label: 'Illustrator' },
    { key: 'colorist', label: 'Colorist' },
    { key: 'publisher', label: 'Publisher' },
  ],
};
@Component({
  selector: 'app-catalog',
  imports: [
    RouterLink,
    PendingIndicator,
    MediaPortrait,
    LibraryTracking,
    RatingSummary,
    CoverEditor,
    WorkDiscovery,
    WorkSources,
  ],
  templateUrl: './catalog.html',
  styleUrls: ['./catalog.scss', './catalog-form.scss'],
})
export class Catalog implements OnInit, OnDestroy {
  private readonly native = inject(NativeClient);
  private contextKey = '';
  private readonly layout = inject(CatalogLayoutPreference);
  protected readonly quickFeedback = signal('');
  protected readonly feedback = signal('');
  protected library = false;
  protected readonly pendingAdds = signal(new Set<string>());
  protected get listPath(): string {
    return this.library ? '/library' : '/catalog';
  }
  protected get formBackLink(): string[] {
    const id = this.route.snapshot.paramMap.get('id');
    return this.library && this.view === 'edit' && id ? [this.listPath, id] : [this.listPath];
  }
  private currentContextKey(): string {
    const context = this.native.activeContext();
    return context ? JSON.stringify(context) : '';
  }
  constructor() {
    effect(() => {
      const current = this.currentContextKey();
      if (current !== this.contextKey) {
        this.contextKey = current;
        this.pendingAdds.set(new Set());
        this.quickFeedback.set('');
        this.cancelTitleSearch();
        untracked(() => {
          if (this.view === 'new') {
            this.sequence++;
            this.loading.set(false);
            if (this.externalReview()) {
              this.confirmationSuspended.set(true);
              this.previewUnavailable.set(false);
              this.error.set('The active profile changed. Search again or continue manually.');
            }
          } else {
            void this.loadRoute(false);
          }
        });
      }
    });
  }
  private readonly client = inject(CatalogClient);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly injector = inject(Injector);
  private readonly discovery = viewChild(WorkDiscovery);
  private readonly formHeading = viewChild<ElementRef<HTMLElement>>('formHeading');
  private readonly reviewNotice = viewChild<ElementRef<HTMLElement>>('reviewNotice');
  private readonly matchingDetails = viewChild<ElementRef<HTMLDetailsElement>>('matchingDetails');
  private readonly matchingTitle = viewChild<ElementRef<HTMLInputElement>>('matchingTitle');
  private readonly publicationStatus =
    viewChild<ElementRef<HTMLSelectElement>>('publicationStatus');
  private observer?: ResizeObserver;
  private resizeTimer?: ReturnType<typeof setTimeout>;
  protected created = false;
  protected readonly mobileDevice = /Android/i.test(navigator.userAgent);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly types = types;
  protected readonly states = states;
  protected readonly fields = fields;
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly genres = signal<string[]>([]);
  protected readonly results = signal<CatalogPage | null>(null);
  protected readonly media = signal<Media | null>(null);
  protected readonly sources = signal<ExternalSource[]>([]);
  protected readonly sourcesError = signal(false);
  protected readonly newForm = signal(false);
  protected readonly externalReview = signal<ExternalReview | null>(null);
  protected readonly confirmationSuspended = signal(false);
  protected readonly previewUnavailable = signal(false);
  protected readonly renewal = signal<ReviewRenewal | null>(null);
  protected readonly primaryMetadata = primaryMetadata;
  protected view: 'list' | 'detail' | 'new' | 'edit' = 'list';
  protected get grid(): boolean {
    return this.layout.grid();
  }
  protected filtersOpen = false;
  protected genreSearch = '';
  protected readonly consumptionStatuses = consumptionStatuses;
  protected readonly consumptionLabels = consumptionLabels;
  protected readonly progressLabel = progressLabel;
  protected query: CatalogQuery & { status: ConsumptionStatus | null } = {
    status: null,
    title: null,
    media_type: null,
    release_state: null,
    genre: null,
    page: 0,
    size: 10,
  };
  protected readonly searchText = signal('');
  protected title = '';
  protected description = '';
  protected releaseDate = '';
  protected endDate = '';
  protected releaseState: ReleaseState | null = 'UPCOMING';
  protected type: MediaType = 'BOOK';
  protected selectedGenres: string[] = [];
  protected values: Record<string, string> = {};
  protected readonly numericErrors = signal<Record<string, string>>({});
  private readonly badNumericInputs = new Set<string>();
  private sequence = 0;
  private discoveryNavigation = 0;
  private titleTimer?: ReturnType<typeof setTimeout>;
  private readonly subscriptions = new Subscription();
  ngOnInit(): void {
    this.contextKey = this.currentContextKey();
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(this.scheduleResize);
      this.observer.observe(this.host.nativeElement);
    }
    window.addEventListener('resize', this.scheduleResize);
    void this.client
      .genres()
      .then((v) => this.genres.set(v))
      .catch(() => this.error.set('Could not load genres.'));
    this.subscriptions.add(
      this.router.events.subscribe((event) => {
        if (event instanceof NavigationStart) {
          this.discoveryNavigation++;
          clearTimeout(this.resizeTimer);
          if (event.navigationTrigger !== 'imperative') this.cancelTitleSearch();
        }
      }),
    );
    this.subscriptions.add(
      combineLatest([this.route.url, this.route.queryParamMap]).subscribe(
        () => void this.loadRoute(),
      ),
    );
  }
  ngOnDestroy(): void {
    this.sequence++;
    this.pendingAdds.set(new Set());
    this.observer?.disconnect();
    window.removeEventListener('resize', this.scheduleResize);
    clearTimeout(this.resizeTimer);
    this.cancelTitleSearch();
    this.subscriptions.unsubscribe();
  }
  protected readonly label = mediaLabel;
  protected readonly providerLabels = providerLabels;
  protected get filterCount(): number {
    return [
      this.query.media_type,
      this.query.release_state,
      this.query.genre,
      this.query.status,
    ].filter(Boolean).length;
  }
  protected clearFilters(): void {
    if (this.filterCount === 0) return;
    this.results.set(null);
    this.query = {
      ...this.query,
      media_type: null,
      release_state: null,
      genre: null,
      status: null,
      page: 0,
    };
    void this.navigateQuery();
  }
  protected get filteredGenres(): string[] {
    const search = this.genreSearch.trim().toLowerCase();
    return this.genres().filter((genre) => this.label(genre).toLowerCase().includes(search));
  }
  protected readonly dateFormatter = new Intl.DateTimeFormat('en', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  protected displayDate(isoDate: string): string {
    return this.dateFormatter.format(new Date(isoDate + 'T00:00:00Z'));
  }
  protected reuseMetadata(details: MediaDetails): string {
    let secondary: string | null = null;
    switch (details.media_type) {
      case 'BOOK':
        secondary = details.edition;
        break;
      case 'FILM':
        secondary = details.saga;
        break;
      case 'SERIES':
        secondary = details.network;
        break;
      case 'MANGA':
        secondary = details.illustrator;
        break;
      case 'COMICS':
        secondary = details.illustrator ?? details.publisher;
        break;
    }
    return [...new Set([primaryMetadata(details), secondary].filter(Boolean))].join(' · ');
  }
  protected detailFields(details: MediaDetails): { label: string; value: string }[] {
    const values = details as unknown as Record<string, string | number | null>;
    const primaryFields: Record<MediaType, string> = {
      BOOK: 'author',
      FILM: 'director',
      SERIES: 'showrunner',
      ANIME: 'studio',
      MANGA: 'mangaka',
      COMICS: 'scenarist',
    };
    return fields[details.media_type].flatMap((field) => {
      if (field.key === primaryFields[details.media_type]) return [];
      const value = values[field.key];
      if (value === null || value === undefined || value === '') return [];
      const label = field.key === 'duration' ? 'Duration' : field.label;
      const text = String(value);
      const formatted =
        field.kind === 'decimal'
          ? text.replace(/\B(?=(\d{3})+(?:\.|$))/g, ',')
          : field.kind === 'enum'
            ? this.label(text)
            : field.key === 'duration'
              ? `${text} minutes`
              : text;
      return [{ label, value: formatted }];
    });
  }
  protected searchTitle(value: string): void {
    this.searchText.set(value);
    this.cancelTitleSearch();
    this.titleTimer = setTimeout(() => {
      this.titleTimer = undefined;
      this.setQuery('title', value, true);
    }, 300);
  }
  private cancelTitleSearch(): void {
    if (this.titleTimer === undefined) return;
    clearTimeout(this.titleTimer);
    this.titleTimer = undefined;
  }
  protected setQuery(
    key: 'title' | 'media_type' | 'release_state' | 'genre' | 'status',
    value: string,
    replaceUrl = false,
  ): void {
    const filter = value || null;
    if (this.query[key] === filter && this.query.page === 0) return;
    this.results.set(null);
    this.query = { ...this.query, [key]: filter, page: 0 };
    void this.navigateQuery(replaceUrl);
  }
  protected get pageCount(): number {
    return Math.max(1, Math.ceil((this.results()?.total ?? 0) / this.query.size));
  }
  protected setGrid(grid: boolean): void {
    if (this.grid === grid) return;
    this.layout.setGrid(grid);
    this.scheduleResize();
  }
  private readonly scheduleResize = (): void => {
    clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => this.resizePage(), 180);
  };
  private resizePage(): void {
    if (this.view !== 'list' || this.router.getCurrentNavigation()) return;
    const hostWidth = this.host.nativeElement.getBoundingClientRect().width;
    if (!hostWidth) return;
    const width = Math.max(0, hostWidth - 48);
    const height = Math.max(0, window.innerHeight - 300);
    const size =
      this.mobileDevice || window.innerWidth <= 768
        ? 10
        : this.grid
          ? Math.max(1, Math.floor((width + 13) / 173)) * Math.max(1, Math.floor(height / 350))
          : (window.innerWidth >= 1350 ? 2 : 1) * Math.max(1, Math.floor(height / 76));
    const bounded = Math.min(100, Math.max(1, size));
    if (bounded === this.query.size) return;
    this.sequence++;
    this.query = {
      ...this.query,
      page: Math.floor((this.query.page * this.query.size) / bounded),
      size: bounded,
    };
    void this.navigateQuery(true);
  }
  protected changePage(change: number): void {
    this.results.set(null);
    this.query = { ...this.query, page: Math.max(0, this.query.page + change) };
    void this.navigateQuery();
  }
  private navigateQuery(replaceUrl = false): Promise<boolean> {
    return this.router.navigate([this.listPath], { queryParams: { ...this.query }, replaceUrl });
  }
  private readQuery(): void {
    const p = this.route.snapshot.queryParamMap;
    const raw = p.get('page');
    const rawSize = Number(p.get('size'));
    const size =
      this.mobileDevice || window.innerWidth <= 768
        ? 10
        : Number.isInteger(rawSize) && rawSize >= 1 && rawSize <= 100
          ? rawSize
          : 10;
    const page = raw && /^\d+$/.test(raw) ? Number(raw) : 0;
    const originalSize = Number.isInteger(rawSize) && rawSize >= 1 && rawSize <= 100 ? rawSize : 10;
    const adjustedPage = Number.isSafeInteger(page) ? Math.floor((page * originalSize) / size) : 0;
    this.query = {
      title: p.get('title'),
      status: this.library
        ? (consumptionStatuses.find((status) => status === p.get('status')) ?? null)
        : null,
      media_type: types.find((t) => t === p.get('media_type')) ?? null,
      release_state: this.library
        ? null
        : (states.find((s) => s === p.get('release_state')) ?? null),
      genre: this.library ? null : p.get('genre'),
      page: Math.min(adjustedPage, Math.floor(2147483647 / size)),
      size,
    };
    this.searchText.set(this.query.title ?? '');
  }
  private async loadRoute(showFeedback = true): Promise<void> {
    const path = this.route.snapshot.routeConfig?.path;
    const navigationInfo = this.router.lastSuccessfulNavigation()?.extras.info;
    this.coverIgnored.set(
      showFeedback &&
        typeof navigationInfo === 'string' &&
        navigationInfo.endsWith(':cover-ignored'),
    );
    this.library = path?.startsWith('library') ?? false;
    const info = this.router.lastSuccessfulNavigation()?.extras.info;
    this.feedback.set(
      showFeedback && typeof info === 'string' && info.startsWith('library:')
        ? this.addedMessage(info.split(':')[1])
        : showFeedback && typeof info === 'string' && info.startsWith('catalog:reused')
          ? 'Existing work confirmed in the shared catalog.'
          : '',
    );
    this.view =
      path === 'catalog/new' || path === 'library/new'
        ? 'new'
        : path?.endsWith('/:id/edit')
          ? 'edit'
          : path === 'catalog/:id' || path === 'library/:id'
            ? 'detail'
            : 'list';
    this.error.set('');
    this.created =
      this.view === 'detail' &&
      (info === 'created' ||
        info === 'library:created' ||
        info === 'library:reused' ||
        info === 'library:already_present');
    this.media.set(null);
    this.sources.set([]);
    this.sourcesError.set(false);
    this.genreSearch = '';
    const seq = ++this.sequence;
    const context = this.currentContextKey();
    const current = () => seq === this.sequence && context === this.currentContextKey();
    if (this.view === 'new') {
      this.reset();
      this.newForm.set(false);
      this.clearReview();
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    try {
      if (this.view === 'list') {
        this.results.set(null);
        this.readQuery();
        const { status, ...query } = this.query;
        const { title, media_type, page, size } = query;
        const expected = this.native.activeContext();
        const result = this.library
          ? expected &&
            (await this.client.listLibrary({ title, media_type, page, size, status }, expected))
          : await this.client.list(query);
        if (!result) return;
        if (current()) {
          const lastPage = Math.max(0, Math.ceil(result.total / this.query.size) - 1);
          if (this.query.page > lastPage) {
            this.query = { ...this.query, page: lastPage };
            void this.navigateQuery(true);
          } else {
            this.results.set(result);
            this.scheduleResize();
          }
        }
      } else {
        const result = await this.client.get(this.route.snapshot.paramMap.get('id')!);
        if (current()) {
          this.media.set(result);
          if (this.view === 'edit') {
            this.fromMedia(result);
          } else {
            void this.native.listExternalSources(result.id).then(
              (sources) => {
                if (current()) this.sources.set(sources);
              },
              () => {
                if (current()) this.sourcesError.set(true);
              },
            );
          }
        }
      }
    } catch (e: unknown) {
      if (current()) this.fail(e);
    } finally {
      if (current()) this.loading.set(false);
    }
  }
  private reset(): void {
    this.title = '';
    this.description = '';
    this.releaseDate = '';
    this.endDate = '';
    this.releaseState = 'UPCOMING';
    this.type = 'BOOK';
    this.selectedGenres = [];
    this.values = {};
    this.badNumericInputs.clear();
    this.numericErrors.set({});
  }
  private fromMedia(m: Media): void {
    const v = m.input;
    this.title = v.title;
    this.description = v.description ?? '';
    this.releaseDate = v.release_date ?? '';
    this.endDate = v.end_date ?? '';
    this.releaseState = v.release_state;
    this.type = v.details.media_type;
    this.selectedGenres = [...v.genres];
    this.values = {};
    this.badNumericInputs.clear();
    this.numericErrors.set({});
    for (const f of fields[this.type]) {
      const val = (v.details as unknown as Record<string, unknown>)[f.key];
      this.values[f.key] = val === null || val === undefined ? '' : String(val);
    }
  }
  protected setType(v: string): void {
    if (this.view === 'new' && types.includes(v as MediaType)) {
      this.type = v as MediaType;
      this.values = {};
      this.badNumericInputs.clear();
      this.numericErrors.set({});
    }
  }

  protected openManual(draft: { title: string; type: MediaType }): void {
    this.reset();
    this.clearReview();
    this.title = draft.title;
    this.type = draft.type;
    this.error.set('');
    this.newForm.set(true);
    this.focusForm();
  }

  protected openExternal(review: ExternalReview): void {
    this.reset();
    this.clearReview();
    const offered = review.preview.offered;
    const { details } = offered;
    this.title = offered.title;
    this.type = details.media_type;
    this.releaseDate = offered.release_date ?? '';
    this.endDate = offered.end_date ?? '';
    this.releaseState = offered.release_state;
    this.selectedGenres = [...offered.genres];
    const values = details as unknown as Partial<Record<string, string | number | null>>;
    this.values = Object.fromEntries(
      fields[this.type].map(({ key }) => [key, String(values[key as ExternalFieldCode] ?? '')]),
    );
    this.externalReview.set(review);
    this.error.set('');
    this.newForm.set(true);
    this.focusForm();
  }

  protected backToDiscovery(): void {
    this.clearReview();
    this.error.set('');
    this.newForm.set(false);
    this.discovery()?.focusTitle();
  }

  protected continueManually(): void {
    this.clearReview();
    this.error.set('');
    this.focusForm();
  }

  protected async refreshExternalPreview(): Promise<void> {
    const review = this.externalReview();
    if (!review || !this.previewUnavailable() || this.loading()) return;
    const operation = this.sequence;
    const navigation = this.discoveryNavigation;
    const context = this.currentContextKey();
    if (context !== this.contextKey) return;
    const current = () =>
      operation === this.sequence &&
      navigation === this.discoveryNavigation &&
      context === this.currentContextKey() &&
      this.externalReview() === review;
    this.loading.set(true);
    this.error.set('');
    try {
      const { preview, destination } = review;
      const updated = await this.native.previewExternal({
        media_type: preview.offered.details.media_type,
        reference: preview.reference,
        edition_id: preview.edition_id,
        destination,
      });
      if (!current()) return;
      this.externalReview.set({ ...review, preview: updated });
      this.previewUnavailable.set(false);
      this.confirmationSuspended.set(false);
      const renewal = this.compareReviews(
        preview,
        updated,
        preview.revision === updated.revision ? 'local_resolution_changed' : 'provider_changed',
        this.library,
      );
      this.renewal.set(
        renewal.changes.length || renewal.sources || preview.revision !== updated.revision
          ? renewal
          : null,
      );
      afterNextRender(
        () => {
          if (this.renewal()) this.reviewNotice()?.nativeElement.focus();
          else this.formHeading()?.nativeElement.focus();
        },
        { injector: this.injector },
      );
    } catch (error: unknown) {
      if (!current()) return;
      const message = discoveryError(error, providerLabels[review.preview.reference.provider]);
      if (message) this.error.set(message);
      else this.fail(error);
    } finally {
      if (operation === this.sequence) this.loading.set(false);
    }
  }

  protected destinationLabel(review: ExternalReview): string {
    if (review.destination.kind === 'catalog') return 'Shared catalog';
    const active = this.native.activeProfile();
    return active ? `My library · ${active.name}` : 'My library';
  }

  protected referenceLabel(reference: ExternalReference): string {
    return `${this.label(reference.namespace)} ${reference.external_id}`;
  }

  protected stagedReviewCover(review: ExternalReview): LibraryCreationCover | undefined {
    if (review.destination.kind === 'library') return this.coverEditor()?.libraryCover();
    const change = this.coverEditor()?.change();
    return change?.kind === 'replace' ? { token: change.token, scope: 'shared' } : undefined;
  }

  protected canApplyReviewCover(review: ExternalReview, scope: CoverScope): boolean {
    const target = review.preview.resolution.target;
    return (
      !target ||
      (review.destination.kind === 'library' && !target.in_my_library && scope === 'personal')
    );
  }

  private compareReviews(
    before: ExternalPreview,
    after: ExternalPreview,
    reason: ExternalReconfirmationReason,
    library: boolean,
  ): ReviewRenewal {
    const changes: ReviewChange[] = [];
    const add = (label: string, previous: string | number | null, current: typeof previous) => {
      if (previous !== current)
        changes.push({
          label,
          before: previous === null ? null : String(previous),
          after: current === null ? null : String(current),
        });
    };
    const previousValues = offeredValues(before.offered);
    const currentValues = offeredValues(after.offered);
    for (const field of Object.keys(externalFieldLabels) as ExternalFieldCode[]) {
      add(externalFieldLabels[field], previousValues[field] ?? null, currentValues[field] ?? null);
    }
    if (after.offered.details.media_type === 'BOOK') {
      add('First published', before.first_publish_year, after.first_publish_year);
    }
    add(
      'Work reference',
      this.referenceLabel(before.reference),
      this.referenceLabel(after.reference),
    );
    add('Selected edition', before.edition_id, after.edition_id);
    const references = (preview: ExternalPreview) =>
      preview.resolution.new_references
        .map((reference) => this.referenceLabel(reference))
        .sort()
        .join(', ');
    add('References to link', references(before) || 'None', references(after) || 'None');

    const previousTarget = before.resolution.target;
    const currentTarget = after.resolution.target;
    const showId =
      previousTarget?.id !== currentTarget?.id && previousTarget?.title === currentTarget?.title;
    const targetLabel = (target: ExternalPreview['resolution']['target']) => {
      if (!target) return 'Create a new catalog work';
      const membership = library
        ? target.in_my_library
          ? ' · Already in your library'
          : ' · Add to your library'
        : '';
      return `Reuse ${target.title}${showId ? ` (${target.id})` : ''}${membership}`;
    };
    add('Catalog match', targetLabel(previousTarget), targetLabel(currentTarget));

    const sources =
      JSON.stringify(before.sources.map((source) => ({ ...source, verified_at: null }))) ===
      JSON.stringify(after.sources.map((source) => ({ ...source, verified_at: null })))
        ? null
        : { before: before.sources, after: after.sources };
    return { reason, changes, sources };
  }

  private clearReview(): void {
    this.externalReview.set(null);
    this.confirmationSuspended.set(false);
    this.previewUnavailable.set(false);
    this.renewal.set(null);
  }

  private focusForm(): void {
    afterNextRender(() => this.formHeading()?.nativeElement.focus(), { injector: this.injector });
  }
  protected setValue(key: string, event: Event): void {
    const control = event.target as HTMLInputElement | HTMLSelectElement;
    this.values[key] = control.value;
    if (control.validity.badInput) this.badNumericInputs.add(key);
    else this.badNumericInputs.delete(key);
    if (this.numericErrors()[key]) {
      this.numericErrors.update((errors) => {
        const remaining = { ...errors };
        delete remaining[key];
        return remaining;
      });
    }
  }

  private numericMessage(field: Field): string {
    return field.kind === 'integer'
      ? `${field.label} must be a whole number from 0 to 2,147,483,647.`
      : `${field.label} must be a non-negative decimal amount, up to 9,999,999,999,999.99 after rounding.`;
  }

  private validateNumericFields(): boolean {
    const errors: Record<string, string> = {};
    for (const field of fields[this.type]) {
      if (field.kind !== 'integer' && field.kind !== 'decimal') continue;
      const value = this.values[field.key]?.trim() ?? '';
      if (
        this.badNumericInputs.has(field.key) ||
        (value && !this.validNumericValue(field, value))
      ) {
        errors[field.key] = this.numericMessage(field);
      }
    }
    this.numericErrors.set(errors);
    return Object.keys(errors).length === 0;
  }

  private validNumericValue(field: Field, value: string): boolean {
    if (field.kind === 'integer') {
      return /^-?\d+$/.test(value) && Number(value) >= 0 && Number(value) <= 2147483647;
    }
    const match = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(value);
    if (!match) return false;
    const [, sign, whole, fraction = ''] = match;
    if ((!whole && !fraction) || (sign === '-' && /[1-9]/.test(whole + fraction))) return false;
    const digits = whole.replace(/^0+/, '');
    if (digits.length > 13) return false;
    const cents = BigInt(digits || '0') * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2));
    return cents + (Number(fraction[2] ?? '0') >= 5 ? 1n : 0n) <= 999999999999999n;
  }
  protected updateGenre(genre: string, selected: boolean): void {
    if (selected === this.selectedGenres.includes(genre) || this.loading()) return;
    this.selectedGenres = selected
      ? [...this.selectedGenres, genre]
      : this.selectedGenres.filter((value) => value !== genre);
  }
  private details(values = this.values): MediaDetails {
    const text = (key: string) => values[key]?.trim() || null;
    const number = (key: string) => {
      const value = text(key);
      return value === null ? null : Number(value);
    };
    switch (this.type) {
      case 'BOOK':
        return {
          media_type: 'BOOK',
          author: text('author'),
          edition: text('edition'),
          page_count: number('page_count'),
        };
      case 'FILM':
        return {
          media_type: 'FILM',
          director: text('director'),
          duration: number('duration'),
          box_office: text('box_office'),
          budget: text('budget'),
          saga: text('saga'),
        };
      case 'SERIES':
        return {
          media_type: 'SERIES',
          seasons_count: number('seasons_count'),
          episodes_count: number('episodes_count'),
          showrunner: text('showrunner'),
          network: text('network'),
          episode_format: text('episode_format') as EpisodeFormat | null,
        };
      case 'ANIME':
        return {
          media_type: 'ANIME',
          studio: text('studio'),
          episodes_count: number('episodes_count'),
          adapted_from: text('adapted_from') as AdaptedFrom | null,
        };
      case 'MANGA':
        return {
          media_type: 'MANGA',
          mangaka: text('mangaka'),
          illustrator: text('illustrator'),
          chapters_count: number('chapters_count'),
          volume_count: number('volume_count'),
          demographic: text('demographic') as Demographic | null,
        };
      case 'COMICS':
        return {
          media_type: 'COMICS',
          scenarist: text('scenarist'),
          volume_count: number('volume_count'),
          illustrator: text('illustrator'),
          colorist: text('colorist'),
          publisher: text('publisher'),
        };
    }
  }
  protected readonly coverEditor = viewChild(CoverEditor);
  protected readonly coverIgnored = signal(false);

  protected async save(): Promise<void> {
    if (this.coverEditor()?.busy()) return;
    if (this.loading() || (this.view !== 'new' && this.view !== 'edit')) return;
    if (this.view === 'new' && !this.newForm()) return;
    const review = this.externalReview();
    const reusing = !!review?.preview.resolution.target;
    if (!reusing && !this.validateNumericFields()) return;
    if (!reusing && !this.releaseState) {
      this.error.set('Choose a publication status.');
      this.publicationStatus()?.nativeElement.focus();
      return;
    }
    const editing = this.view === 'edit';
    const id = this.media()?.id;
    if (editing && (!id || id !== this.route.snapshot.paramMap.get('id'))) return;
    const operation = this.sequence;
    const context = this.currentContextKey();
    try {
      const input: MediaInput = {
        title: this.title,
        description: reusing ? null : this.description || null,
        release_date: this.releaseDate || null,
        end_date: reusing ? null : this.endDate || null,
        // The confirmation contract requires a status. Reuse cannot create the work if its target changed.
        release_state: this.releaseState ?? 'UPCOMING',
        genres: reusing ? [] : this.selectedGenres,
        details: this.details(reusing ? {} : this.values),
      };
      if (!input.title.trim()) {
        this.error.set('Enter a title.');
        const matchingDetails = this.matchingDetails()?.nativeElement;
        if (matchingDetails) {
          matchingDetails.open = true;
          this.matchingTitle()?.nativeElement.focus();
        }
        return;
      }
      if (review) {
        await this.saveExternal(review, input);
        return;
      }
      this.loading.set(true);
      this.error.set('');
      if (this.library && !editing) {
        const expected = this.native.activeContext();
        if (!expected || context !== this.contextKey) return;
        const cover = this.coverEditor()?.libraryCover();
        const result = await (cover
          ? this.client.createAndAdd(input, expected, cover)
          : this.client.createAndAdd(input, expected));
        if (operation === this.sequence && context === this.currentContextKey()) {
          await this.router.navigate(['/library', result.media.id], {
            info: `library:${result.outcome}${cover && !result.cover_applied ? ':cover-ignored' : ''}`,
            queryParamsHandling: 'preserve',
          });
        }
        return;
      }
      const cover = this.coverEditor()?.change();
      const result = editing
        ? await (cover ? this.client.update(id!, input, cover) : this.client.update(id!, input))
        : await (cover?.kind === 'replace'
            ? this.client.create(input, cover)
            : this.client.create(input));
      if (operation === this.sequence)
        await this.router.navigate([this.listPath, result.id], {
          queryParamsHandling: 'preserve',
          info: editing ? undefined : 'created',
        });
    } catch (e: unknown) {
      if (operation === this.sequence) this.fail(e);
    } finally {
      if (operation === this.sequence) this.loading.set(false);
    }
  }

  private async saveExternal(review: ExternalReview, input: MediaInput): Promise<void> {
    if (this.confirmationSuspended()) return;
    const operation = this.sequence;
    const navigation = this.discoveryNavigation;
    const context = this.currentContextKey();
    if (context !== this.contextKey) return;
    const current = () =>
      operation === this.sequence &&
      navigation === this.discoveryNavigation &&
      context === this.currentContextKey();
    const stagedCover = this.stagedReviewCover(review);
    const cover =
      stagedCover && this.canApplyReviewCover(review, stagedCover.scope) ? stagedCover : undefined;
    this.loading.set(true);
    this.error.set('');
    try {
      const result = await this.native.confirmExternal({
        media_type: input.details.media_type,
        reference: review.preview.reference,
        edition_id: review.preview.edition_id,
        revision: review.preview.revision,
        preview_token: review.preview.preview_token,
        expected_media_id: review.preview.resolution.target?.id ?? null,
        destination: review.destination,
        input,
        ...(cover ? { cover } : {}),
      });
      if (!current()) return;
      if (result.kind === 'reconfirm') {
        this.externalReview.set({ ...review, preview: result.preview });
        this.renewal.set(
          this.compareReviews(review.preview, result.preview, result.reason, this.library),
        );
        afterNextRender(() => this.reviewNotice()?.nativeElement.focus(), {
          injector: this.injector,
        });
        return;
      }
      const ignored = stagedCover && !result.cover_applied ? ':cover-ignored' : '';
      const info =
        review.destination.kind === 'library'
          ? `library:${result.outcome}${ignored}`
          : result.outcome === 'created'
            ? 'created'
            : `catalog:reused${ignored}`;
      await this.router.navigate([this.listPath, result.media.id], {
        info,
        queryParamsHandling: 'preserve',
      });
    } catch (error: unknown) {
      if (!current()) return;
      const message = discoveryError(error, providerLabels[review.preview.reference.provider]);
      if (message) {
        this.error.set(message);
        if (
          error &&
          typeof error === 'object' &&
          'code' in error &&
          error.code === 'external_preview_unavailable'
        ) {
          this.previewUnavailable.set(true);
          this.confirmationSuspended.set(true);
        }
        if (
          error &&
          typeof error === 'object' &&
          'code' in error &&
          (error.code === 'external_not_found' ||
            error.code === 'external_rights_unavailable' ||
            error.code === 'external_unconfigured' ||
            error.code === 'external_invalid_edition' ||
            error.code === 'stale_context')
        ) {
          this.confirmationSuspended.set(true);
        }
      } else {
        this.fail(error);
      }
    } finally {
      if (operation === this.sequence) this.loading.set(false);
    }
  }
  protected requestDelete(dialog: HTMLDialogElement, restriction: HTMLElement): void {
    if (this.loading()) return;
    if (this.media()?.referenced_by_library) {
      restriction.focus();
    } else {
      dialog.showModal();
    }
  }

  protected async remove(dialog: HTMLDialogElement): Promise<void> {
    const id = this.media()?.id;
    if (!id || this.loading() || this.media()?.referenced_by_library) return;
    const operation = this.sequence;
    dialog.close();
    this.loading.set(true);
    try {
      await this.client.delete(id);
      if (operation === this.sequence)
        await this.router.navigate([this.listPath], { queryParamsHandling: 'preserve' });
    } catch (e: unknown) {
      if (operation === this.sequence) this.fail(e);
    } finally {
      if (operation === this.sequence) this.loading.set(false);
    }
  }
  private addedMessage(outcome: unknown): string {
    switch (outcome) {
      case 'created':
        return 'Work created and added to your library.';
      case 'reused':
        return 'Existing work added to your library.';
      case 'already_present':
        return 'This work is already in your library.';
      default:
        return '';
    }
  }
  protected async quickAdd(item: Media): Promise<void> {
    const expected = this.native.activeContext();
    const context = this.currentContextKey();
    if (
      !expected ||
      context !== this.contextKey ||
      this.pendingAdds().has(item.id) ||
      item.in_my_library ||
      this.library ||
      this.view !== 'list'
    )
      return;

    const pending = new Set(this.pendingAdds()).add(item.id);
    this.pendingAdds.set(pending);
    const operation = this.sequence;
    const current = () =>
      context === this.currentContextKey() &&
      this.view === 'list' &&
      !this.library &&
      this.pendingAdds().has(item.id);
    this.error.set('');
    this.quickFeedback.set('');
    try {
      const result = await this.client.add(item.id, expected);
      if (current()) {
        if (operation === this.sequence) {
          this.results.update(
            (page) =>
              page && {
                ...page,
                items: page.items.map((row) => (row.id === item.id ? result.media : row)),
              },
          );
        } else {
          // A new filter or page may have read the catalog before the addition committed.
          void this.loadRoute(false);
        }
        this.quickFeedback.set(this.addedMessage(result.outcome));
      }
    } catch (error: unknown) {
      if (current()) this.fail(error);
    } finally {
      if (context === this.currentContextKey()) {
        this.pendingAdds.update((ids) => {
          const remaining = new Set(ids);
          remaining.delete(item.id);
          return remaining;
        });
      }
    }
  }
  private readonly trackingPanel = viewChild(LibraryTracking);

  canLeaveTracking(): Promise<boolean> | boolean {
    if (this.contextKey !== this.currentContextKey()) return true;
    return this.trackingPanel()?.flushBeforeLeaving() ?? true;
  }

  protected readonly saveTracking = async (
    entryId: string,
    change: TrackingChange,
  ): Promise<boolean> => {
    const expected = this.native.activeContext();
    const context = this.currentContextKey();
    const operation = this.sequence;
    const current = () =>
      operation === this.sequence &&
      context === this.currentContextKey() &&
      this.media()?.my_tracking?.entry_id === entryId;
    if (!expected || context !== this.contextKey || !current()) return false;
    if (this.loading()) throw new Error('Membership operation in progress');
    const work = await this.client.updateTracking(entryId, expected, change);
    if (!current()) return false;
    this.media.update(
      (currentWork) =>
        currentWork && {
          ...currentWork,
          my_tracking: work.my_tracking,
          average_rating_hundredths: work.average_rating_hundredths,
        },
    );
    return true;
  };

  protected acceptCover(work: Media): void {
    this.media.update((currentWork) =>
      currentWork?.id === work.id &&
      currentWork.my_tracking?.entry_id === work.my_tracking?.entry_id
        ? { ...currentWork, personal_cover: work.personal_cover }
        : currentWork,
    );
  }

  protected async changeMembership(dialog?: HTMLDialogElement): Promise<void> {
    const item = this.media();
    const expected = this.native.activeContext();
    const context = this.currentContextKey();
    if (!item || !expected || this.loading() || context !== this.contextKey) return;
    if (dialog) dialog.close();
    const operation = this.sequence;
    const current = () => operation === this.sequence && context === this.currentContextKey();
    this.loading.set(true);
    this.error.set('');
    this.feedback.set('');
    try {
      const result: LibraryAddResult | undefined = dialog
        ? await this.client.removeFromLibrary(item.id, expected).then(() => undefined)
        : await this.client.add(item.id, expected);
      if (!current()) return;
      const media = await this.client.get(item.id);
      if (current()) {
        this.media.set(media);
        this.feedback.set(
          result ? this.addedMessage(result.outcome) : 'Work removed from your library.',
        );
      }
    } catch (e: unknown) {
      if (current()) this.fail(e);
    } finally {
      if (current()) this.loading.set(false);
    }
  }
  private fail(error: unknown): void {
    const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null;
    if (
      code === 'invalid_field' &&
      typeof error === 'object' &&
      error !== null &&
      'field' in error
    ) {
      const field = fields[this.type].find(
        (item) => item.key === error.field && (item.kind === 'integer' || item.kind === 'decimal'),
      );
      if (field) {
        this.numericErrors.set({ [field.key]: this.numericMessage(field) });
        return;
      }
    }
    if (code === 'cover_token_unavailable') {
      this.error.set('The cover selection expired. Choose the image again and retry.');
      return;
    }
    const media = this.media();
    if (code === 'media_referenced' && media) {
      this.media.set({ ...media, referenced_by_library: true });
    }
    this.error.set(
      code === 'media_referenced'
        ? 'This work cannot be deleted while referenced by a library.'
        : code === 'stale_context'
          ? 'The active profile changed. Open the work again to continue.'
          : code === 'duplicate_media'
            ? 'A work with this title, type and date already exists.'
            : code === 'busy'
              ? 'Vault is busy. Please try again.'
              : code === 'missing_media'
                ? 'This work is no longer available.'
                : code === 'invalid_field'
                  ? 'Check the work information and try again.'
                  : 'Could not complete the request. Please try again.',
    );
  }
}
