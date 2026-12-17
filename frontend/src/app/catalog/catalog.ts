import { I18n } from '../i18n/i18n';
import { formatCalendarDate, formatNumber, normalizeDecimalInput } from '../i18n/formats';
import { ipcErrorCode } from '../i18n/ipc-error';
import type { StaticMessageKey } from '../i18n/messages';
import { combineLatest, Subscription } from 'rxjs';
import {
  Component,
  computed,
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
import { consumptionLabel, consumptionStatuses, progressLabel } from './tracking-display';
import { CatalogLayoutPreference } from './catalog-layout-preference';
import {
  externalFieldLabel,
  externalFieldLabels,
  offeredValues,
  providerLabels,
} from './external-display';
import { discoveryError } from './external-feedback';
import {
  mediaLabel,
  primaryMetadata,
  publicationField,
  publicationLabel,
  releaseDateLabel,
} from './media-display';
import { ExternalReview, WorkDiscovery } from './work-discovery';
import { WorkSources } from './work-sources';

type CatalogFeedbackKey =
  | 'catalog.existingWorkConfirmedInTheSharedCatalog'
  | 'catalog.workCreatedAndAddedToYourLibrary'
  | 'catalog.existingWorkAddedToYourLibrary'
  | 'catalog.thisWorkIsAlreadyInYourLibrary'
  | 'catalog.workRemovedFromYourLibrary';

type Field = {
  key: string;
  label: StaticMessageKey;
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
    { key: 'author', label: 'catalog.author' },
    { key: 'edition', label: 'catalog.edition' },
    { key: 'page_count', label: 'catalog.pages', kind: 'integer' },
  ],
  FILM: [
    { key: 'director', label: 'catalog.director' },
    { key: 'duration', label: 'catalog.durationMinutes', kind: 'integer' },
    { key: 'box_office', label: 'catalog.boxOffice', kind: 'decimal' },
    { key: 'budget', label: 'catalog.budget', kind: 'decimal' },
    { key: 'saga', label: 'catalog.saga' },
  ],
  SERIES: [
    { key: 'seasons_count', label: 'catalog.seasons', kind: 'integer' },
    { key: 'episodes_count', label: 'catalog.episodes', kind: 'integer' },
    { key: 'showrunner', label: 'catalog.showrunner' },
    { key: 'network', label: 'catalog.network' },
    {
      key: 'episode_format',
      label: 'catalog.episodeFormat',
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
    { key: 'studio', label: 'catalog.studio' },
    { key: 'episodes_count', label: 'catalog.episodes', kind: 'integer' },
    {
      key: 'adapted_from',
      label: 'catalog.adaptedFrom',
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
    { key: 'mangaka', label: 'catalog.mangaka' },
    { key: 'illustrator', label: 'catalog.illustrator' },
    { key: 'chapters_count', label: 'catalog.chapters', kind: 'integer' },
    { key: 'volume_count', label: 'catalog.volumes', kind: 'integer' },
    {
      key: 'demographic',
      label: 'catalog.demographic',
      kind: 'enum',
      options: ['SHONEN', 'SEINEN', 'SHOJO', 'JOSEI'],
    },
  ],
  COMICS: [
    { key: 'scenarist', label: 'catalog.scenarist' },
    { key: 'volume_count', label: 'catalog.volumes', kind: 'integer' },
    { key: 'illustrator', label: 'catalog.illustrator' },
    { key: 'colorist', label: 'catalog.colorist' },
    { key: 'publisher', label: 'catalog.publisher' },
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
  protected readonly i18n = inject(I18n);
  protected readonly quickFeedback = signal<CatalogFeedbackKey | ''>('');
  protected readonly feedback = signal<CatalogFeedbackKey | ''>('');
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
              this.errorMessage.set(() =>
                this.i18n.t('catalog.theActiveProfileChangedSearchAgainOrContinueManually'),
              );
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
  private readonly discardDialog = viewChild<ElementRef<HTMLDialogElement>>('discardDialog');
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
  private readonly errorMessage = signal<(() => string) | null>(null);
  protected error(): string {
    return this.errorMessage()?.() ?? '';
  }
  protected readonly genres = signal<string[]>([]);
  protected readonly results = signal<CatalogPage | null>(null);
  protected readonly media = signal<Media | null>(null);
  protected readonly sources = signal<ExternalSource[]>([]);
  protected readonly sourcesError = signal(false);
  protected readonly newForm = signal(false);
  protected readonly externalReview = signal<ExternalReview | null>(null);
  protected readonly confirmationSuspended = signal(false);
  protected readonly previewUnavailable = signal(false);
  private readonly renewalInput = signal<Parameters<Catalog['compareReviews']> | null>(null);
  protected readonly renewal = computed(() => {
    const input = this.renewalInput();
    return input ? this.compareReviews(...input) : null;
  });
  protected primaryMetadata(details: MediaDetails): string | null {
    return primaryMetadata(details, this.i18n);
  }
  protected number(value: number, options?: Intl.NumberFormatOptions): string {
    return formatNumber(value, this.i18n.language(), options);
  }
  protected view: 'list' | 'detail' | 'new' | 'edit' = 'list';
  protected get grid(): boolean {
    return this.layout.grid();
  }
  protected filtersOpen = false;
  protected genreSearch = '';
  protected readonly consumptionStatuses = consumptionStatuses;
  protected statusLabel(status: ConsumptionStatus, type?: MediaType): string {
    return consumptionLabel(this.i18n, status, type);
  }
  protected progressLabel(progress: Parameters<typeof progressLabel>[1]): string {
    return progressLabel(this.i18n, progress);
  }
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
  protected readonly numericErrors = signal<Record<string, Field>>({});
  private readonly badNumericInputs = new Set<string>();
  private draftBaseline: string | null = null;
  private formRouteKey: string | null = null;
  private savingDraft = false;
  private discardDecision?: { result: Promise<boolean>; resolve: (discard: boolean) => void };
  private sequence = 0;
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
      .catch(() => this.errorMessage.set(() => this.i18n.t('catalog.couldNotLoadGenres')));
    this.subscriptions.add(
      this.router.events.subscribe((event) => {
        if (event instanceof NavigationStart) {
          clearTimeout(this.resizeTimer);
          if (event.navigationTrigger !== 'imperative') this.cancelTitleSearch();
        }
      }),
    );
    this.subscriptions.add(
      combineLatest([this.route.url, this.route.queryParamMap]).subscribe(() => {
        const { routeConfig, paramMap } = this.route.snapshot;
        const path = routeConfig?.path;
        const formKey =
          path?.endsWith('/new') || path?.endsWith('/edit')
            ? `${path}:${paramMap.get('id')}`
            : null;
        if (formKey && formKey === this.formRouteKey) return;
        this.formRouteKey = formKey;
        void this.loadRoute();
      }),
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
    this.resolveDiscard(false);
  }

  canLeaveDraft(): boolean | Promise<boolean> {
    if (this.savingDraft || this.coverEditor()?.busy()) return false;
    if (this.draftBaseline === null || this.draftBaseline === this.draftSnapshot()) return true;
    if (this.discardDecision) return this.discardDecision.result;
    const dialog = this.discardDialog()?.nativeElement;
    if (!dialog) return false;
    let resolve!: (discard: boolean) => void;
    const result = new Promise<boolean>((complete) => (resolve = complete));
    this.discardDecision = { result, resolve };
    dialog.showModal();
    return result;
  }

  protected resolveDiscard(discard: boolean): void {
    const decision = this.discardDecision;
    if (!decision) return;
    this.discardDecision = undefined;
    this.discardDialog()?.nativeElement.close();
    decision.resolve(discard);
  }

  private draftSnapshot(includeCover = true): string {
    const cover = includeCover ? this.coverEditor() : undefined;
    return JSON.stringify({
      title: this.title,
      description: this.description,
      releaseDate: this.releaseDate,
      endDate: this.endDate,
      releaseState: this.releaseState,
      type: this.type,
      genres: [...this.selectedGenres].sort(),
      values: fields[this.type].map(({ key }) => this.values[key] ?? ''),
      badNumericInputs: [...this.badNumericInputs].sort(),
      cover: this.library && this.view === 'new' ? cover?.libraryCover() : cover?.change(),
    });
  }
  protected label(value: string): string {
    return mediaLabel(value, this.i18n);
  }
  protected stateLabel(value: ReleaseState, type?: MediaType | null): string {
    return publicationLabel(this.i18n, value, type);
  }
  protected stateField(type?: MediaType | null): string {
    return publicationField(this.i18n, type);
  }
  protected dateLabel(type: MediaType): string {
    return releaseDateLabel(this.i18n, type);
  }
  protected fieldOption(field: Field, value: string): string {
    return this.label(field.key === 'adapted_from' && value === 'DRAMA' ? 'sourceTv' : value);
  }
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
  protected displayDate(isoDate: string): string {
    return formatCalendarDate(isoDate, this.i18n.language());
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
    return [...new Set([this.primaryMetadata(details), secondary].filter(Boolean))].join(' · ');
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
      const label = this.i18n.t(field.key === 'duration' ? 'catalog.duration' : field.label);
      const text = String(value);
      const formatted =
        field.kind === 'decimal'
          ? this.number(Number(text), { minimumFractionDigits: 2, maximumFractionDigits: 2 })
          : field.kind === 'enum'
            ? this.fieldOption(field, text)
            : field.key === 'duration'
              ? this.i18n.t('catalog.minuteCount', { count: Number(value) })
              : typeof value === 'number'
                ? this.number(value)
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
          ? 'catalog.existingWorkConfirmedInTheSharedCatalog'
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
    this.errorMessage.set(null);
    this.created =
      this.view === 'detail' &&
      (info === 'created' ||
        info === 'library:created' ||
        info === 'library:reused' ||
        info === 'library:already_present');
    this.media.set(null);
    this.draftBaseline = null;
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
            this.draftBaseline = this.draftSnapshot(false);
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
    this.draftBaseline = this.draftSnapshot(false);
    this.errorMessage.set(null);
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
    this.draftBaseline = this.draftSnapshot(false);
    this.errorMessage.set(null);
    this.newForm.set(true);
    this.focusForm();
  }

  protected async backToDiscovery(): Promise<void> {
    if (!(await this.canLeaveDraft())) return;
    this.clearReview();
    this.draftBaseline = null;
    this.errorMessage.set(null);
    this.newForm.set(false);
    this.discovery()?.focusTitle();
  }

  protected continueManually(): void {
    this.clearReview();
    this.errorMessage.set(null);
    this.focusForm();
  }

  protected async refreshExternalPreview(): Promise<void> {
    const review = this.externalReview();
    if (!review || !this.previewUnavailable() || this.loading()) return;
    const operation = this.sequence;
    const context = this.currentContextKey();
    if (context !== this.contextKey) return;
    const current = () =>
      operation === this.sequence &&
      context === this.currentContextKey() &&
      this.externalReview() === review;
    this.loading.set(true);
    this.errorMessage.set(null);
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
      const renewal: Parameters<Catalog['compareReviews']> = [
        preview,
        updated,
        preview.revision === updated.revision ? 'local_resolution_changed' : 'provider_changed',
        this.library,
      ];
      const { changes, sources } = this.compareReviews(...renewal);
      this.renewalInput.set(
        changes.length || sources || preview.revision !== updated.revision ? renewal : null,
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
      const message = () =>
        discoveryError(this.i18n, error, providerLabels[review.preview.reference.provider]);
      if (message()) this.errorMessage.set(message);
      else this.fail(error);
    } finally {
      if (operation === this.sequence) this.loading.set(false);
    }
  }

  protected destinationLabel(review: ExternalReview): string {
    if (review.destination.kind === 'catalog') return this.i18n.t('catalog.sharedCatalog');
    const active = this.native.activeProfile();
    return active
      ? this.i18n.t('catalog.libraryProfile', { name: active.name })
      : this.i18n.t('catalog.myLibrary');
  }

  protected referenceLabel(reference: ExternalReference): string {
    const key =
      reference.namespace === 'work'
        ? 'source.workNamespace'
        : reference.namespace === 'edition'
          ? 'source.editionNamespace'
          : reference.namespace === 'show'
            ? 'source.showNamespace'
            : 'source.itemNamespace';
    return `${this.i18n.t(key)} ${reference.external_id}`;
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
    const previousValues = offeredValues(before.offered, this.i18n);
    const currentValues = offeredValues(after.offered, this.i18n);
    for (const field of Object.keys(externalFieldLabels) as ExternalFieldCode[]) {
      add(
        externalFieldLabel(field, this.i18n),
        previousValues[field] ?? null,
        currentValues[field] ?? null,
      );
    }
    if (after.offered.details.media_type === 'BOOK') {
      add(
        this.i18n.t('catalog.firstPublished'),
        before.first_publish_year,
        after.first_publish_year,
      );
    }
    add(
      this.i18n.t('catalog.workReference'),
      this.referenceLabel(before.reference),
      this.referenceLabel(after.reference),
    );
    add(this.i18n.t('catalog.selectedEdition'), before.edition_id, after.edition_id);
    const references = (preview: ExternalPreview) =>
      preview.resolution.new_references
        .map((reference) => this.referenceLabel(reference))
        .sort()
        .join(', ');
    add(
      this.i18n.t('catalog.referencesToLink'),
      references(before) || this.i18n.t('catalog.none'),
      references(after) || this.i18n.t('catalog.none'),
    );

    const previousTarget = before.resolution.target;
    const currentTarget = after.resolution.target;
    const showId =
      previousTarget?.id !== currentTarget?.id && previousTarget?.title === currentTarget?.title;
    const targetLabel = (target: ExternalPreview['resolution']['target']) => {
      if (!target) return this.i18n.t('catalog.createANewCatalogWork');
      const membership = library
        ? target.in_my_library
          ? ` · ${this.i18n.t('catalog.inMyLibrary')}`
          : ` · ${this.i18n.t('catalog.addToMyLibrary')}`
        : '';
      return `${this.i18n.t('catalog.reuseNamed', { name: target.title })}${showId ? ` (${target.id})` : ''}${membership}`;
    };
    add(
      this.i18n.t('catalog.catalogMatch'),
      targetLabel(previousTarget),
      targetLabel(currentTarget),
    );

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
    this.renewalInput.set(null);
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

  protected numericMessage(field: Field): string {
    return this.i18n.t(field.kind === 'integer' ? 'catalog.integerError' : 'catalog.decimalError', {
      field: this.i18n.t(field.label),
      maximum: this.number(field.kind === 'integer' ? 2147483647 : 9999999999999.99),
    });
  }

  private validateNumericFields(): boolean {
    const errors: Record<string, Field> = {};
    for (const field of fields[this.type]) {
      if (field.kind !== 'integer' && field.kind !== 'decimal') continue;
      const value = this.values[field.key]?.trim() ?? '';
      if (
        this.badNumericInputs.has(field.key) ||
        (value && !this.validNumericValue(field, value))
      ) {
        errors[field.key] = field;
      }
    }
    this.numericErrors.set(errors);
    return Object.keys(errors).length === 0;
  }

  private validNumericValue(field: Field, value: string): boolean {
    if (field.kind === 'integer') {
      return /^-?\d+$/.test(value) && Number(value) >= 0 && Number(value) <= 2147483647;
    }
    const match = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(normalizeDecimalInput(value) ?? '');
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
          box_office: normalizeDecimalInput(text('box_office') ?? ''),
          budget: normalizeDecimalInput(text('budget') ?? ''),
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
    if (this.loading() || this.discardDecision || (this.view !== 'new' && this.view !== 'edit'))
      return;
    if (this.view === 'new' && !this.newForm()) return;
    const review = this.externalReview();
    const reusing = !!review?.preview.resolution.target;
    if (!reusing && !this.validateNumericFields()) return;
    if (!reusing && !this.releaseState) {
      this.errorMessage.set(() => this.i18n.t('catalog.chooseAPublicationStatus'));
      this.publicationStatus()?.nativeElement.focus();
      return;
    }
    const editing = this.view === 'edit';
    const id = this.media()?.id;
    if (editing && (!id || id !== this.route.snapshot.paramMap.get('id'))) return;
    const operation = this.sequence;
    const context = this.currentContextKey();
    this.savingDraft = true;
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
        this.errorMessage.set(() => this.i18n.t('catalog.enterATitle'));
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
      this.errorMessage.set(null);
      if (this.library && !editing) {
        const expected = this.native.activeContext();
        if (!expected || context !== this.contextKey) return;
        const cover = this.coverEditor()?.libraryCover();
        const result = await (cover
          ? this.client.createAndAdd(input, expected, cover)
          : this.client.createAndAdd(input, expected));
        if (operation === this.sequence && context === this.currentContextKey()) {
          this.markDraftSaved();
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
      if (operation === this.sequence) {
        this.markDraftSaved();
        await this.router.navigate([this.listPath, result.id], {
          queryParamsHandling: 'preserve',
          info: editing ? undefined : 'created',
        });
      }
    } catch (e: unknown) {
      if (operation === this.sequence) this.fail(e);
    } finally {
      this.savingDraft = false;
      if (operation === this.sequence) this.loading.set(false);
    }
  }

  private markDraftSaved(): void {
    this.draftBaseline = this.draftSnapshot();
    this.savingDraft = false;
  }

  private async saveExternal(review: ExternalReview, input: MediaInput): Promise<void> {
    if (this.confirmationSuspended()) return;
    const operation = this.sequence;
    const context = this.currentContextKey();
    if (context !== this.contextKey) return;
    const current = () => operation === this.sequence && context === this.currentContextKey();
    const stagedCover = this.stagedReviewCover(review);
    const cover =
      stagedCover && this.canApplyReviewCover(review, stagedCover.scope) ? stagedCover : undefined;
    this.loading.set(true);
    this.errorMessage.set(null);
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
        this.renewalInput.set([review.preview, result.preview, result.reason, this.library]);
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
      this.markDraftSaved();
      await this.router.navigate([this.listPath, result.media.id], {
        info,
        queryParamsHandling: 'preserve',
      });
    } catch (error: unknown) {
      if (!current()) return;
      const message = () =>
        discoveryError(this.i18n, error, providerLabels[review.preview.reference.provider]);
      if (message()) {
        this.errorMessage.set(message);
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
  private addedMessage(outcome: unknown): CatalogFeedbackKey | '' {
    switch (outcome) {
      case 'created':
        return 'catalog.workCreatedAndAddedToYourLibrary';
      case 'reused':
        return 'catalog.existingWorkAddedToYourLibrary';
      case 'already_present':
        return 'catalog.thisWorkIsAlreadyInYourLibrary';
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
    this.errorMessage.set(null);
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
    this.errorMessage.set(null);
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
          result ? this.addedMessage(result.outcome) : 'catalog.workRemovedFromYourLibrary',
        );
      }
    } catch (e: unknown) {
      if (current()) this.fail(e);
    } finally {
      if (current()) this.loading.set(false);
    }
  }
  private fail(error: unknown): void {
    const code = ipcErrorCode(error);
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
        this.numericErrors.set({ [field.key]: field });
        return;
      }
    }
    if (code === 'cover_token_unavailable') {
      this.errorMessage.set(() =>
        this.i18n.t('catalog.theCoverSelectionExpiredChooseTheImageAgainAndRetry'),
      );
      return;
    }
    const media = this.media();
    if (code === 'media_referenced' && media) {
      this.media.set({ ...media, referenced_by_library: true });
    }
    this.errorMessage.set(() =>
      code === 'media_referenced'
        ? this.i18n.t('catalog.thisWorkCannotBeDeletedWhileReferencedByALibrary')
        : code === 'stale_context'
          ? this.i18n.t('catalog.theActiveProfileChangedOpenTheWorkAgainToContinue')
          : code === 'duplicate_media'
            ? this.i18n.t('catalog.aWorkWithThisTitleTypeAndDateAlreadyExists')
            : code === 'busy'
              ? this.i18n.t('catalog.vaultIsBusyPleaseTryAgain')
              : code === 'missing_media'
                ? this.i18n.t('catalog.thisWorkIsNoLongerAvailable')
                : code === 'invalid_field'
                  ? this.i18n.t('catalog.checkTheWorkInformationAndTryAgain')
                  : this.i18n.t('catalog.couldNotCompleteTheRequestPleaseTryAgain'),
    );
  }
}
