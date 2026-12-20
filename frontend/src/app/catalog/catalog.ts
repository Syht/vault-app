import { Location } from '@angular/common';
import { I18n } from '../i18n/i18n';
import {
  formatCalendarDate,
  formatNumber,
  parsePartialDate,
  partialDateIso,
} from '../i18n/formats';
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
  CsvExportResult,
  EpisodeDuration,
  FieldWarning,
  TrackingProgress,
  WarningCode,
  IdentityAction,
  IdentityCandidate,
  IdentityDecision,
  IdentityReview,
  ConfirmIdentityCover,
  CoverScope,
  LibraryCreationCover,
  LibraryAddResult,
  CatalogQuery,
  CollectionChange,
  CollectionSummary,
  LibraryQuery,
  ConsumptionStatus,
  TrackingChange,
  Media,
  MediaDetails,
  MediaInput,
  MediaType,
  ReleaseState,
  ComicsFormat,
  MangaFormat,
  PartialDate,
  SourceMaterial,
  Demographic,
  ExternalPreview,
  ExternalFieldCode,
  ExternalReconfirmationReason,
  ExternalReference,
  ExternalSource,
  SagaSummary,
  ChangeSagaRequest,
  WorkSagaChanges,
} from '../native/generated/contracts';
import { NativeClient } from '../native/native-client';
import { PendingIndicator } from '../pending-indicator';
import { CoverEditor } from './cover-editor';
import { ContributorInput } from './contributor-input';
import { MediaPortrait } from './media-portrait';
import { CollectionEditor } from './collection-editor';
import { WorkPicker } from './work-picker';
import { WorkCollections } from './work-collections';
import { CatalogOrdering } from './catalog-ordering';
import { CatalogClient } from './catalog-client';
import { CsvTemplates } from './csv-templates';
import { LibraryTracking } from './library-tracking';
import { RatingSummary } from './rating-summary';
import { consumptionLabel, consumptionStatuses, progressLabel } from './tracking-display';
import { CatalogLayoutPreference } from './catalog-layout-preference';
import {
  coverCredit,
  externalFieldLabel,
  externalFieldLabels,
  offeredValues,
  offersProviderCover,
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
  kind?: 'integer' | 'contributors' | 'enum';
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
    { key: 'authors', label: 'catalog.author', kind: 'contributors' },
    { key: 'edition', label: 'catalog.edition' },
    { key: 'page_count', label: 'catalog.pages', kind: 'integer' },
  ],
  FILM: [
    { key: 'directors', label: 'catalog.director', kind: 'contributors' },
    { key: 'duration', label: 'catalog.durationMinutes', kind: 'integer' },
  ],
  SERIES: [
    { key: 'seasons_count', label: 'catalog.seasons', kind: 'integer' },
    { key: 'episodes_count', label: 'catalog.episodes', kind: 'integer' },
    { key: 'creators', label: 'catalog.creator', kind: 'contributors' },
  ],
  ANIME: [
    { key: 'studios', label: 'catalog.studio', kind: 'contributors' },
    { key: 'seasons_count', label: 'catalog.seasons', kind: 'integer' },
    { key: 'episodes_count', label: 'catalog.episodes', kind: 'integer' },
    {
      key: 'source_material',
      label: 'catalog.adaptedFrom',
      kind: 'enum',
      options: [
        'ORIGINAL',
        'MANGA',
        'LIGHT_NOVEL',
        'NOVEL_OR_SHORT_STORY',
        'VISUAL_NOVEL',
        'VIDEO_GAME',
        'WEBTOON',
        'COMICS',
        'FILM',
        'TV_SERIES',
        'OTHER_SOURCE',
      ],
    },
  ],
  MANGA: [
    { key: 'authors', label: 'catalog.mangaka', kind: 'contributors' },
    { key: 'illustrators', label: 'catalog.illustrator', kind: 'contributors' },
    { key: 'chapters_count', label: 'catalog.chapters', kind: 'integer' },
    { key: 'volume_count', label: 'catalog.volumes', kind: 'integer' },
    {
      key: 'demographic',
      label: 'catalog.demographic',
      kind: 'enum',
      options: ['SHONEN', 'SEINEN', 'SHOJO', 'JOSEI', 'KODOMO'],
    },
  ],
  COMICS: [
    { key: 'writers', label: 'catalog.scenarist', kind: 'contributors' },
    { key: 'volume_count', label: 'catalog.volumes', kind: 'integer' },
    { key: 'illustrators', label: 'catalog.illustrator', kind: 'contributors' },
    { key: 'colorists', label: 'catalog.colorist', kind: 'contributors' },
    { key: 'publisher', label: 'catalog.publisher' },
  ],
};
@Component({
  selector: 'app-catalog',
  imports: [
    CsvTemplates,
    RouterLink,
    PendingIndicator,
    MediaPortrait,
    LibraryTracking,
    RatingSummary,
    CoverEditor,
    ContributorInput,
    WorkDiscovery,
    WorkSources,
    CatalogOrdering,
    CollectionEditor,
    WorkPicker,
    WorkCollections,
  ],
  templateUrl: './catalog.html',
  styleUrls: ['./catalog.scss', './catalog-form.scss'],
})
export class Catalog implements OnInit, OnDestroy {
  private readonly native = inject(NativeClient);
  protected readonly orderingContext = this.native.activeContext;
  protected refreshOrdering(): void {
    this.sequence++;
    if (this.query.page === 0) void this.loadRoute(false);
    else {
      this.query = { ...this.query, page: 0 };
      void this.navigateQuery(true);
    }
  }
  private contextKey = '';
  private readonly layout = inject(CatalogLayoutPreference);
  protected readonly i18n = inject(I18n);
  protected readonly quickFeedback = signal<CatalogFeedbackKey | ''>('');
  protected readonly feedback = signal<CatalogFeedbackKey | ''>('');
  protected readonly exportingCsv = signal(false);
  protected readonly csvExportStatus = signal<CsvExportResult | 'failed' | null>(null);
  protected readonly csvMenuOpen = signal(false);
  protected readonly fullCatalogHasWorks = signal(false);

  protected async toggleCsvMenu(): Promise<void> {
    this.csvMenuOpen.update((open) => !open);
    if (!this.csvMenuOpen()) return;
    this.fullCatalogHasWorks.set(false);
    if (this.canExportFilteredCsv || !this.hasCsvQuery) return;
    try {
      const { total } = await this.client.list(this.csvQuery(false));
      this.fullCatalogHasWorks.set(total > 0);
    } catch {
      this.fullCatalogHasWorks.set(false);
    }
  }

  protected get hasCsvQuery(): boolean {
    return !!this.query.title || this.filterCount > 0;
  }

  protected get canExportFilteredCsv(): boolean {
    return this.hasCsvQuery && (this.results()?.total ?? 0) > 0;
  }

  protected get canExportFullCsv(): boolean {
    return (this.results()?.total ?? 0) > 0 || this.fullCatalogHasWorks();
  }

  protected closeCsvOnBlur(event: FocusEvent): void {
    if (
      event.currentTarget instanceof HTMLElement &&
      event.relatedTarget instanceof Node &&
      event.currentTarget.contains(event.relatedTarget)
    )
      return;
    this.csvMenuOpen.set(false);
  }

  private csvQuery(filtered: boolean): CatalogQuery {
    const { title, media_type, release_state, missing_release_state, genre, saga_id } = this.query;
    return {
      title: filtered ? title : null,
      media_type: filtered ? media_type : null,
      release_state: filtered ? release_state : null,
      missing_release_state: filtered && missing_release_state,
      genre: filtered ? genre : null,
      ...(filtered && saga_id ? { saga_id } : {}),
      page: 0,
      size: 1,
    };
  }

  protected async exportCsv(filtered: boolean): Promise<void> {
    if (this.exportingCsv() || !(filtered ? this.canExportFilteredCsv : this.canExportFullCsv))
      return;
    this.exportingCsv.set(true);
    this.csvExportStatus.set(null);
    try {
      const result = await this.client.exportCsv(this.csvQuery(filtered));
      if (result.saved) {
        this.csvExportStatus.set(result);
      }
    } catch {
      this.csvExportStatus.set('failed');
    } finally {
      this.exportingCsv.set(false);
    }
  }
  protected library = false;
  protected readonly pendingAdds = signal(new Set<string>());
  protected get listPath(): string {
    return this.collectionId
      ? '/collections/' + this.collectionId
      : this.library
        ? '/library'
        : '/catalog';
  }
  protected collectionId: string | null = null;
  protected readonly collections = signal<CollectionSummary[]>([]);
  protected get collection(): CollectionSummary | undefined {
    return this.collections().find(({ id }) => id === this.collectionId);
  }
  protected readonly collectionBusy = signal(false);
  protected readonly workEntry = (work: Media): string => work.my_tracking!.entry_id;

  protected readonly findCollectionWorks = (title: string, page: number, size: number) => {
    const expected = this.native.activeContext();
    if (!expected || !this.collectionId || this.contextKey !== this.currentContextKey()) {
      return Promise.reject(new Error('Collection context unavailable'));
    }
    return this.client.listLibrary(
      {
        title,
        page,
        size,
        media_type: null,
        genre: null,
        status: null,
        exclude_collection_id: this.collectionId,
      },
      expected,
    );
  };

  protected readonly appendCollectionWorks = (entry_ids: string[]): Promise<boolean> =>
    this.collectionId
      ? this.changeCollection({ action: 'add', collection_id: this.collectionId, entry_ids })
      : Promise.resolve(false);

  protected readonly changeCollection = async (change: CollectionChange): Promise<boolean> => {
    const expected = this.native.activeContext();
    const context = this.currentContextKey();
    const seq = this.sequence;
    const current = () => seq === this.sequence && context === this.currentContextKey();
    if (!expected || context !== this.contextKey || this.collectionBusy()) return false;
    this.collectionBusy.set(true);
    try {
      await this.client.changeCollection(expected, change);
      if (!current()) return false;
      if (change.action === 'delete') await this.router.navigate(['/collections']);
      else await this.loadRoute(false);
      return true;
    } catch (error) {
      if (current()) this.fail(error);
      return false;
    } finally {
      this.collectionBusy.set(false);
    }
  };

  protected removeCollectionWork(work: Media): void {
    const entry_id = work.my_tracking?.entry_id;
    if (this.collectionId && entry_id) {
      void this.changeCollection({ action: 'remove', collection_id: this.collectionId, entry_id });
    }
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
            this.identityReview.set(null);
            this.confirmedRemoval.set(null);
            this.identityDraft = null;
            if (this.externalReview()) {
              this.confirmationSuspended.set(true);
              this.previewUnavailable.set(false);
              this.errorMessage.set(() =>
                this.i18n.t('catalog.theActiveProfileChangedSearchAgain'),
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
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);
  private readonly discovery = viewChild(WorkDiscovery);
  private readonly detailHeading = viewChild<ElementRef<HTMLElement>>('detailHeading');
  private readonly randomButton = viewChild<ElementRef<HTMLButtonElement>>('randomButton');
  private readonly listHeading = viewChild<ElementRef<HTMLElement>>('listHeading');
  private readonly formHeading = viewChild<ElementRef<HTMLElement>>('formHeading');
  private readonly discardDialog = viewChild<ElementRef<HTMLDialogElement>>('discardDialog');
  private readonly reviewNotice = viewChild<ElementRef<HTMLElement>>('reviewNotice');
  private readonly matchingDetails = viewChild<ElementRef<HTMLDetailsElement>>('matchingDetails');
  private readonly matchingTitle = viewChild<ElementRef<HTMLInputElement>>('matchingTitle');
  private observer?: ResizeObserver;
  private resizeTimer?: ReturnType<typeof setTimeout>;
  protected readonly mobileDevice = /Android/i.test(navigator.userAgent);
  protected readonly compactSearch = signal(this.mobileDevice || window.innerWidth <= 768);
  private readonly location = inject(Location);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly types = types;
  protected readonly states = states;
  protected readonly picking = signal(false);
  protected randomReturnState: { randomListScroll?: number } = {};
  protected readonly loading = signal(false);
  private readonly errorMessage = signal<(() => string) | null>(null);
  protected error(): string {
    return this.errorMessage()?.() ?? '';
  }
  protected readonly genres = signal<string[]>([]);
  protected readonly sagas = signal<SagaSummary[]>([]);
  protected readonly workSagas = signal<SagaSummary[]>([]);
  protected readonly sagaSearch = signal('');
  protected selectedSagaName(): string {
    return (
      this.sagas().find(({ id }) => id === this.query.saga_id)?.name ?? this.i18n.t('saga.all')
    );
  }
  protected readonly sagaBusy = signal(false);
  protected readonly sagaFailed = signal(false);
  protected readonly draftNewSaga = signal('');
  protected readonly draftSagaSelection = signal<Record<string, boolean>>({});
  protected readonly draftSagaSearch = signal('');
  protected readonly filteredDraftSagas = computed(() => {
    const search = this.normalizedSagaName(this.draftSagaSearch());
    return this.sagas().filter(({ name }) => this.normalizedSagaName(name).includes(search));
  });
  protected readonly draftSagaHomonyms = computed(() => {
    const name = this.normalizedSagaName(this.draftNewSaga());
    return name ? this.sagas().filter((saga) => this.normalizedSagaName(saga.name) === name) : [];
  });
  protected readonly externalSagaChoice = signal<{
    review: ExternalReview;
    input: MediaInput;
    decision?: IdentityDecision;
    candidates: SagaSummary[];
  } | null>(null);
  protected readonly matchingWorkSagas = computed(() => {
    const linked = new Set(this.workSagas().map(({ id }) => id));
    const search = this.normalizedSagaName(this.sagaSearch());
    return this.sagas().filter(
      ({ id, name }) => !linked.has(id) && this.normalizedSagaName(name).includes(search),
    );
  });
  protected readonly homonymousSagas = computed(() => {
    const name = this.normalizedSagaName(this.sagaSearch());
    return name ? this.sagas().filter((saga) => this.normalizedSagaName(saga.name) === name) : [];
  });
  protected get fromSaga(): string | null {
    return this.route.snapshot.queryParamMap.get('from_saga');
  }

  private normalizedSagaName(name: string): string {
    return name.trim().replace(/\s+/gu, ' ').toLowerCase().normalize('NFC');
  }

  protected draftSagaSelected(id: string): boolean {
    return this.draftSagaSelection()[id] ?? this.workSagas().some((saga) => saga.id === id);
  }

  protected selectDraftSaga(id: string, selected: boolean): void {
    this.draftSagaSelection.update((selection) => ({ ...selection, [id]: selected }));
  }

  private draftSagaChanges(): WorkSagaChanges | undefined {
    const previous = new Set(this.workSagas().map(({ id }) => id));
    const add: string[] = [];
    const remove: string[] = [];
    for (const [id, selected] of Object.entries(this.draftSagaSelection())) {
      if (selected && !previous.has(id)) add.push(id);
      if (!selected && previous.has(id)) remove.push(id);
    }
    const create = this.draftNewSaga().trim() || null;
    return add.length || remove.length || create ? { add, remove, create } : undefined;
  }

  protected openSagaAssociation(dialog: HTMLDialogElement): void {
    this.sagaSearch.set('');
    this.sagaFailed.set(false);
    dialog.showModal();
  }

  protected createWorkSaga(dialog: HTMLDialogElement, work: Media): void {
    const name = this.sagaSearch().trim();
    if (name)
      void this.changeWorkSaga(work, { action: 'create', name, work_ids: [work.id] }, dialog);
  }

  protected async changeWorkSaga(
    work: Media,
    change: ChangeSagaRequest,
    dialog?: HTMLDialogElement,
  ): Promise<void> {
    if (this.sagaBusy()) return;
    const operation = this.sequence;
    this.sagaBusy.set(true);
    this.sagaFailed.set(false);
    try {
      await this.client.changeSaga(change);
      const [all, linked] = await Promise.all([
        this.client.listSagas(),
        this.client.listSagas(work.id),
      ]);
      if (operation === this.sequence) {
        this.sagas.set(all);
        this.workSagas.set(linked);
        dialog?.close();
      }
    } catch {
      if (operation === this.sequence) this.sagaFailed.set(true);
    } finally {
      this.sagaBusy.set(false);
    }
  }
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
  protected query: CatalogQuery & { status: ConsumptionStatus | null; collection_id?: string } = {
    status: null,
    title: null,
    media_type: null,
    release_state: null,
    missing_release_state: false,
    genre: null,
    page: 0,
    size: 10,
  };
  protected readonly searchText = signal('');
  protected title = '';
  protected originalTitle = '';
  protected description = '';
  protected releaseDate = '';
  protected endDate = '';
  protected releaseState: ReleaseState | null = null;
  private storedDetails: MediaDetails | ExternalPreview['offered']['details'] | null = null;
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
    const editor = this.coverEditor();
    const cover = includeCover && !editor?.hasAutomaticSelection() ? editor : undefined;
    return JSON.stringify({
      title: this.title,
      originalTitle: this.originalTitle,
      description: this.description,
      releaseDate: this.releaseDate,
      endDate: this.endDate,
      releaseState: this.releaseState,
      type: this.type,
      format: this.publicationFormat,
      episodeMode: this.episodeMode,
      episodeMinutes: this.episodeMinutes,
      genres: [...this.selectedGenres].sort(),
      sagas: this.draftSagaChanges(),
      values: fields[this.type].map(({ key }) => this.values[key] ?? ''),
      pendingContributors: Object.values(this.pendingContributors)
        .map((value) => value.trim())
        .filter(Boolean),
      badNumericInputs: [...this.badNumericInputs].sort(),
      cover: this.library && this.view === 'new' ? cover?.libraryCover() : cover?.change(),
    });
  }
  protected label(value: string): string {
    return mediaLabel(value, this.i18n);
  }
  protected stateLabel(
    value: ReleaseState,
    type?: MediaType | null,
    format?: MangaFormat | ComicsFormat | null,
  ): string {
    return publicationLabel(this.i18n, value, type, format);
  }
  protected stateField(type?: MediaType | null): string {
    return publicationField(this.i18n, type);
  }
  protected dateLabel(type: MediaType): string {
    return releaseDateLabel(this.i18n, type);
  }
  protected fieldOption(value: string): string {
    return this.label(value);
  }
  protected readonly providerLabels = providerLabels;
  protected readonly coverCredit = coverCredit;
  protected get filterCount(): number {
    return [
      this.query.media_type,
      this.query.release_state,
      this.query.missing_release_state,
      this.query.genre,
      this.query.saga_id,
      this.query.collection_id,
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
      missing_release_state: false,
      genre: null,
      saga_id: undefined,
      collection_id: undefined,
      status: null,
      page: 0,
    };
    void this.navigateQuery();
  }
  protected get filteredGenres(): string[] {
    const search = this.genreSearch.trim().toLowerCase();
    return this.genres().filter((genre) => this.label(genre).toLowerCase().includes(search));
  }
  protected readonly partialDateIso = partialDateIso;
  protected displayDate(date: PartialDate): string {
    return formatCalendarDate(date, this.i18n.language());
  }
  protected get allowedStates(): ReleaseState[] {
    if (this.type === 'SERIES' || this.type === 'ANIME' || this.publicationFormat === 'SERIES')
      return states;
    return states.filter((state) => state !== 'ONGOING' && state !== 'HIATUS');
  }
  protected get showEndDate(): boolean {
    const serialized =
      this.type === 'SERIES' || this.type === 'ANIME' || this.publicationFormat === 'SERIES';
    return (
      serialized &&
      (this.releaseState === null ||
        this.releaseState === 'COMPLETE' ||
        this.releaseState === 'CANCELED')
    );
  }
  protected publicationFormat: MangaFormat | ComicsFormat | null = null;
  protected episodeMode: EpisodeDuration['kind'] | '' = '';
  protected episodeMinutes = '';
  protected get publicationFormats(): (MangaFormat | ComicsFormat)[] {
    if (this.type === 'MANGA') return ['SERIES', 'ONE_SHOT'];
    if (this.type === 'COMICS') return ['STANDALONE_ALBUM', 'SERIES'];
    return [];
  }
  protected formatLabel(format: MangaFormat | ComicsFormat): string {
    return format === 'SERIES'
      ? this.i18n.t('catalog.serialPublicationFormat')
      : this.label(format);
  }

  protected get formatBlocked(): boolean {
    return (
      !this.externalReview()?.preview.resolution.target &&
      (this.type === 'MANGA' || this.type === 'COMICS') &&
      !this.publicationFormat
    );
  }

  protected get formFields() {
    const format = this.publicationFormat;
    return fields[this.type].filter(({ key }) => {
      if (key === 'chapters_count' || key === 'volume_count') return format === 'SERIES';
      return true;
    });
  }

  protected reuseMetadata(details: MediaDetails): string {
    let secondary: string | null = null;
    switch (details.media_type) {
      case 'BOOK':
        secondary = details.edition;
        break;
      case 'MANGA':
        secondary = details.illustrators.join(', ');
        break;
      case 'COMICS':
        secondary = details.illustrators.join(', ') || details.publisher;
        break;
    }
    return [...new Set([this.primaryMetadata(details), secondary].filter(Boolean))].join(' · ');
  }
  protected detailFields(details: MediaDetails): { label: string; value: string }[] {
    const values = details as unknown as Record<string, string | string[] | number | null>;
    const primaryFields: Record<MediaType, string> = {
      BOOK: 'authors',
      FILM: 'directors',
      SERIES: 'creators',
      ANIME: 'studios',
      MANGA: 'authors',
      COMICS: 'writers',
    };
    const result = fields[details.media_type].flatMap((field) => {
      if (field.key === primaryFields[details.media_type]) return [];
      const value = values[field.key];
      if (value === null || value === undefined || value === '') return [];
      const label = this.i18n.t(field.key === 'duration' ? 'catalog.duration' : field.label);
      const text = Array.isArray(value) ? value.join(', ') : String(value);
      if (!text) return [];
      const formatted =
        field.kind === 'enum'
          ? this.fieldOption(text)
          : field.key === 'duration'
            ? this.i18n.t('catalog.minuteCount', { count: Number(value) })
            : typeof value === 'number'
              ? this.number(value)
              : text;
      return [{ label, value: formatted }];
    });
    if ('format' in details) {
      result.unshift({
        label: this.i18n.t('catalog.format'),
        value: this.formatLabel(details.format),
      });
    }
    if ('episode_duration' in details && details.episode_duration) {
      const duration = details.episode_duration;
      result.push({
        label: this.i18n.t('catalog.episodeDuration'),
        value:
          duration.kind === 'variable'
            ? this.i18n.t('catalog.variableDuration')
            : this.i18n.t('catalog.minuteCount', { count: duration.minutes }),
      });
    }
    return result;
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
    key:
      'title' | 'media_type' | 'release_state' | 'genre' | 'status' | 'saga_id' | 'collection_id',
    value: string,
    replaceUrl = false,
  ): void {
    const missingStatus =
      key === 'release_state' ? value === 'missing' : this.query.missing_release_state;
    const filter =
      key === 'saga_id' || key === 'collection_id'
        ? value || undefined
        : key === 'release_state' && missingStatus
          ? null
          : value || null;
    if (
      this.query[key] === filter &&
      this.query.missing_release_state === missingStatus &&
      this.query.page === 0
    )
      return;
    this.results.set(null);
    this.query = { ...this.query, [key]: filter, missing_release_state: missingStatus, page: 0 };
    void this.navigateQuery(replaceUrl);
  }
  protected get canPickRandom(): boolean {
    return (
      !this.loading() &&
      !this.picking() &&
      this.searchText() === (this.query.title ?? '') &&
      (this.results()?.total ?? 0) > 0
    );
  }

  private libraryQuery(
    { title, media_type, genre, saga_id, page, size }: CatalogQuery,
    status: ConsumptionStatus | null,
    collectionFilter?: string,
  ): LibraryQuery {
    const collection_id = this.collectionId ?? collectionFilter;
    return {
      title,
      media_type,
      genre,
      page,
      size,
      status,
      ...(saga_id ? { saga_id } : {}),
      ...(collection_id ? { collection_id } : {}),
    };
  }

  protected async pickRandom(): Promise<void> {
    if (!this.canPickRandom || this.router.currentNavigation()) return;
    const seq = this.sequence;
    const queryAtStart = this.query;
    const expected = this.native.activeContext();
    const context = this.currentContextKey();
    const current = () =>
      seq === this.sequence &&
      this.query === queryAtStart &&
      this.searchText() === (this.query.title ?? '') &&
      context === this.currentContextKey() &&
      !this.router.currentNavigation();
    this.picking.set(true);
    this.errorMessage.set(null);
    try {
      const { status, collection_id, ...query } = queryAtStart;
      const id = this.library
        ? expected &&
          (await this.client.pickLibrary({
            query: this.libraryQuery(query, status, collection_id),
            expected,
          }))
        : await this.client.pickCatalog({ query });
      if (!current()) return;
      if (!id) {
        await this.loadRoute(false);
        return;
      }
      const state = this.saveListPosition();
      await this.router.navigate([this.listPath, id], {
        queryParamsHandling: 'preserve',
        state,
      });
    } catch (error: unknown) {
      if (current()) this.fail(error);
    } finally {
      this.picking.set(false);
    }
  }

  protected workUrl(id: string): string {
    return this.router.serializeUrl(
      this.router.createUrlTree([this.listPath, id], {
        queryParamsHandling: 'preserve',
      }),
    );
  }

  protected openWork(event: MouseEvent, id: string): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    const state = this.collectionId ? this.saveListPosition() : undefined;
    void this.router.navigate([this.listPath, id], { queryParamsHandling: 'preserve', state });
  }

  private saveListPosition(): { randomListScroll: number } {
    const document = this.host.nativeElement.ownerDocument;
    const state = { randomListScroll: document.scrollingElement?.scrollTop ?? 0 };
    this.location.replaceState(this.router.url, '', {
      ...(this.location.getState() as object),
      ...state,
    });
    return state;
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
    this.compactSearch.set(this.mobileDevice || window.innerWidth <= 768);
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
    return this.router.navigate([this.listPath], {
      queryParams: {
        ...this.query,
        missing_release_state: this.query.missing_release_state || null,
      },
      replaceUrl,
    });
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
      missing_release_state:
        !this.library && p.get('missing_release_state') === 'true' && !p.get('release_state'),
      genre: p.get('genre'),
      collection_id:
        this.library && !this.collectionId ? (p.get('collection_id') ?? undefined) : undefined,
      ...(p.has('saga_id') ? { saga_id: p.get('saga_id') ?? undefined } : {}),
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
    this.collectionId = this.route.snapshot.paramMap.get('collectionId');
    this.library = !!this.collectionId || (path?.startsWith('library') ?? false);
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
          : path === 'catalog/:id' ||
              path === 'library/:id' ||
              path === 'collections/:collectionId/:id'
            ? 'detail'
            : 'list';
    const scroller = this.host.nativeElement.ownerDocument.scrollingElement;
    const { randomListScroll } = (this.location.getState() ?? {}) as {
      randomListScroll?: number;
    };
    this.randomReturnState =
      this.view === 'detail' && typeof randomListScroll === 'number' ? { randomListScroll } : {};
    this.errorMessage.set(null);
    this.media.set(null);
    this.workSagas.set([]);
    this.draftNewSaga.set('');
    this.draftSagaSearch.set('');
    this.draftSagaSelection.set({});
    this.externalSagaChoice.set(null);
    this.draftBaseline = null;
    this.sources.set([]);
    this.sourcesError.set(false);
    this.genreSearch = '';
    const seq = ++this.sequence;
    const context = this.currentContextKey();
    const current = () => seq === this.sequence && context === this.currentContextKey();
    void this.client
      .listSagas()
      .then((items) => {
        if (current()) this.sagas.set(items);
      })
      .catch(() => {
        if (current()) this.sagaFailed.set(true);
      });
    if (this.view === 'new') {
      this.reset();
      this.newForm.set(false);
      this.clearReview();
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.collections.set([]);
    try {
      const expected = this.native.activeContext();
      if (expected && (this.collectionId || (this.library && this.view === 'list'))) {
        const collections = await this.client.listCollections(expected);
        if (!current()) return;
        this.collections.set(collections);
        if (this.collectionId && !this.collection) {
          await this.router.navigate(['/collections'], { replaceUrl: true });
          return;
        }
      }
      if (this.view === 'list') {
        this.results.set(null);
        this.readQuery();
        const { status, collection_id, ...query } = this.query;
        if (collection_id && !this.collections().some(({ id }) => id === collection_id)) {
          this.query = { ...this.query, collection_id: undefined, page: 0 };
          await this.navigateQuery(true);
          return;
        }
        const result = this.library
          ? expected &&
            (await this.client.listLibrary(
              this.libraryQuery(query, status, collection_id),
              expected,
            ))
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
            if (showFeedback && typeof randomListScroll === 'number' && scroller) {
              afterNextRender(
                () => {
                  if (!current()) return;
                  this.randomButton()?.nativeElement.focus({ preventScroll: true });
                  scroller.scrollTop = randomListScroll;
                },
                { injector: this.injector },
              );
            } else if (
              showFeedback &&
              typeof navigationInfo === 'string' &&
              navigationInfo.startsWith('detail:return:')
            ) {
              const id = navigationInfo.slice('detail:return:'.length);
              afterNextRender(
                () => {
                  if (!current()) return;
                  const origin = this.host.nativeElement.querySelector<HTMLElement>(
                    `[data-work-id="${CSS.escape(id)}"]`,
                  );
                  (origin ?? this.listHeading()?.nativeElement)?.focus();
                },
                { injector: this.injector },
              );
            }
          }
        }
      } else {
        const result = await this.client.get(this.route.snapshot.paramMap.get('id')!);
        if (current()) {
          this.media.set(result);
          void this.client
            .listSagas(result.id)
            .then((items) => {
              if (current()) this.workSagas.set(items);
            })
            .catch(() => {
              if (current()) this.sagaFailed.set(true);
            });
          if (this.view === 'edit') {
            this.fromMedia(result);
            this.draftBaseline = this.draftSnapshot(false);
          } else {
            if (showFeedback) {
              afterNextRender(
                () => {
                  const document = this.host.nativeElement.ownerDocument;
                  if (current() && document.activeElement === document.body) {
                    this.detailHeading()?.nativeElement.focus({ preventScroll: true });
                  }
                },
                { injector: this.injector },
              );
            }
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
    this.originalTitle = '';
    this.storedDetails = null;
    this.description = '';
    this.releaseDate = '';
    this.endDate = '';
    this.releaseState = null;
    this.type = 'BOOK';
    this.publicationFormat = null;
    this.episodeMode = '';
    this.episodeMinutes = '';
    this.selectedGenres = [];
    this.values = {};
    this.pendingContributors = {};
    this.badNumericInputs.clear();
    this.numericErrors.set({});
  }
  private fromMedia(m: Media): void {
    const v = m.input;
    this.title = v.title;
    this.originalTitle = v.original_title ?? '';
    this.description = v.description ?? '';
    this.releaseDate = v.release_date ? partialDateIso(v.release_date) : '';
    this.endDate = v.end_date ? partialDateIso(v.end_date) : '';
    this.releaseState = v.release_state;
    this.type = v.details.media_type;
    this.selectedGenres = [...v.genres];
    this.loadDetailFields(v.details);
    this.badNumericInputs.clear();
    this.numericErrors.set({});
  }
  private loadDetailFields(details: NonNullable<Catalog['storedDetails']>): void {
    this.storedDetails = details;
    this.pendingContributors = {};
    this.publicationFormat = 'format' in details ? details.format : null;
    const duration = 'episode_duration' in details ? details.episode_duration : null;
    this.episodeMode = duration?.kind ?? '';
    this.episodeMinutes = duration?.kind === 'minutes' ? String(duration.minutes) : '';
    const values = details as unknown as Record<string, string | string[] | number | null>;
    this.values = Object.fromEntries(
      fields[this.type].map(({ key }) => {
        const value = values[key];
        return [key, Array.isArray(value) ? value.join('\n') : String(value ?? '')];
      }),
    );
  }
  protected setType(v: string): void {
    if (this.view === 'new' && types.includes(v as MediaType)) {
      this.type = v as MediaType;
      this.publicationFormat = this.type === 'MANGA' ? 'SERIES' : null;
      this.episodeMode = '';
      this.episodeMinutes = '';
      this.storedDetails = null;
      this.values = {};
      this.pendingContributors = {};
      this.badNumericInputs.clear();
      this.numericErrors.set({});
    }
  }

  protected openManual(draft: { title: string; type: MediaType }): void {
    this.reset();
    this.clearReview();
    this.title = draft.title;
    this.type = draft.type;
    this.publicationFormat = this.type === 'MANGA' ? 'SERIES' : null;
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
    this.originalTitle = offered.original_title ?? '';
    this.releaseDate = offered.release_date ? partialDateIso(offered.release_date) : '';
    this.endDate = offered.end_date ? partialDateIso(offered.end_date) : '';
    this.releaseState = offered.release_state;
    this.selectedGenres = [...offered.genres];
    this.loadDetailFields(details);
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

  protected providerCoverRequest(review: ExternalReview | null | undefined) {
    if (
      !review ||
      !offersProviderCover(
        review.preview.reference.provider,
        review.preview.offered.details.media_type,
      ) ||
      review.preview.resolution.target
    )
      return null;
    const { preview, destination } = review;
    return {
      media_type: preview.offered.details.media_type,
      reference: preview.reference,
      edition_id: preview.edition_id,
      revision: preview.revision,
      preview_token: preview.preview_token,
      destination,
    };
  }

  protected canChangePreviewDestination(): boolean {
    const review = this.externalReview();
    return (
      !!review &&
      !!this.native.activeContext() &&
      !this.loading() &&
      !this.confirmationSuspended() &&
      !this.coverEditor()?.busy() &&
      this.stagedReviewCover(review)?.scope !== 'personal'
    );
  }

  protected async changePreviewDestination(input: HTMLInputElement): Promise<void> {
    const review = this.externalReview();
    const includeLibrary = input.checked;
    input.checked = review?.destination.kind === 'library';
    const expected = this.native.activeContext();
    if (
      !review ||
      !expected ||
      !this.canChangePreviewDestination() ||
      includeLibrary === (review.destination.kind === 'library')
    )
      return;
    const destination = includeLibrary
      ? { kind: 'library' as const, expected }
      : { kind: 'catalog' as const };
    const operation = this.sequence;
    const context = this.currentContextKey();
    const current = () =>
      operation === this.sequence &&
      context === this.currentContextKey() &&
      review === this.externalReview();
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const { preview } = review;
      const updated = await this.native.rebindExternalPreview({
        media_type: preview.offered.details.media_type,
        reference: preview.reference,
        edition_id: preview.edition_id,
        preview_token: preview.preview_token,
        revision: preview.revision,
        destination,
      });
      if (!current()) return;
      this.externalReview.set({ preview: updated, destination });
      this.externalDeciding.set(false);
      this.renewalInput.set(null);
    } catch (error) {
      if (!current()) return;
      const code = ipcErrorCode(error);
      if (code === 'external_preview_unavailable' || code === 'stale_context') {
        this.confirmationSuspended.set(true);
        this.previewUnavailable.set(code === 'external_preview_unavailable');
      }
      const message = () =>
        discoveryError(this.i18n, error, providerLabels[review.preview.reference.provider]);
      if (message()) this.errorMessage.set(message);
      else this.fail(error);
    } finally {
      if (operation === this.sequence) this.loading.set(false);
    }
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
        interface_language: this.i18n.language(),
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
        preview.revision.split('.')[0] === updated.revision.split('.')[0]
          ? 'local_resolution_changed'
          : 'provider_changed',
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
      if (ipcErrorCode(error) === 'invalid_field') {
        this.fail(error);
        return;
      }
      const message = () =>
        discoveryError(this.i18n, error, providerLabels[review.preview.reference.provider]);
      if (message()) this.errorMessage.set(message);
      else this.fail(error);
    } finally {
      if (operation === this.sequence) this.loading.set(false);
    }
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
    this.warningRequest++;
    this.warningKey = '';
    this.draftWarnings.set([]);
    this.invalidMetadata.set(null);
    this.identityReview.set(null);
    this.confirmedRemoval.set(null);
    this.identityDraft = null;
    this.externalDeciding.set(false);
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
    this.clearMetadataError(key);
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
  protected pendingContributors: Record<string, string> = {};

  protected setContributors(key: string, value: string): void {
    this.values[key] = value;
    this.clearMetadataError(key);
    this.validateWarnings();
  }

  protected numericMessage(field: Field): string {
    return this.i18n.t('catalog.integerError', {
      field: this.i18n.t(field.label),
      maximum: this.number(2147483647),
    });
  }
  private validateNumericFields(): boolean {
    const errors: Record<string, Field> = {};
    for (const field of this.formFields) {
      if (field.kind !== 'integer') continue;
      const value = this.values[field.key]?.trim() ?? '';
      const min = this.numericMinimum(field);
      if (
        this.badNumericInputs.has(field.key) ||
        (value && (!/^\d+$/.test(value) || Number(value) < min || Number(value) > 2147483647))
      ) {
        errors[field.key] = field;
      }
    }
    this.numericErrors.set(errors);
    return Object.keys(errors).length === 0;
  }
  protected numericMinimum(field: Field): number {
    return field.key === 'page_count' || field.key === 'duration' ? 1 : 0;
  }
  protected updateGenre(genre: string, selected: boolean): void {
    if (selected === this.selectedGenres.includes(genre) || this.loading()) return;
    this.selectedGenres = selected
      ? [...this.selectedGenres, genre]
      : this.selectedGenres.filter((value) => value !== genre);
  }
  private details(): MediaDetails | null {
    const text = (key: string) => this.values[key]?.trim() || null;
    const number = (key: string) => {
      const value = text(key);
      return value === null ? null : Number(value);
    };
    const contributors = (key: string): string[] => {
      const raw = this.values[key] ?? '';
      const pending = this.pendingContributors[key]?.trim();
      const original = (this.storedDetails as unknown as Record<string, unknown> | null)?.[key];
      const names =
        Array.isArray(original) && raw === original.join('\n')
          ? original
          : raw.trim()
            ? raw.split(/\r?\n/)
            : [];
      return pending ? [...names, pending] : names;
    };
    const episodeDuration: EpisodeDuration | null =
      this.episodeMode === 'minutes'
        ? { kind: 'minutes', minutes: Number(this.episodeMinutes) }
        : this.episodeMode === 'variable'
          ? { kind: 'variable' }
          : null;
    const format = this.publicationFormat;
    switch (this.type) {
      case 'BOOK':
        return {
          media_type: 'BOOK',
          authors: contributors('authors'),
          edition: text('edition'),
          page_count: number('page_count'),
        };
      case 'FILM':
        return {
          media_type: 'FILM',
          directors: contributors('directors'),
          duration: number('duration'),
        };
      case 'SERIES':
        return {
          media_type: 'SERIES',
          seasons_count: number('seasons_count'),
          episodes_count: number('episodes_count'),
          creators: contributors('creators'),
          episode_duration: episodeDuration,
        };
      case 'ANIME':
        return {
          media_type: 'ANIME',
          studios: contributors('studios'),
          seasons_count: number('seasons_count'),
          episodes_count: number('episodes_count'),
          episode_duration: episodeDuration,
          source_material: text('source_material') as SourceMaterial | null,
        };
      case 'MANGA':
        if (format !== 'SERIES' && format !== 'ONE_SHOT') return null;
        return {
          media_type: 'MANGA',
          format,
          authors: contributors('authors'),
          illustrators: contributors('illustrators'),
          chapters_count: format === 'SERIES' ? number('chapters_count') : null,
          volume_count: format === 'SERIES' ? number('volume_count') : null,
          demographic: text('demographic') as Demographic | null,
        };
      case 'COMICS':
        if (format !== 'SERIES' && format !== 'STANDALONE_ALBUM') return null;
        return {
          media_type: 'COMICS',
          format,
          writers: contributors('writers'),
          volume_count: format === 'SERIES' ? number('volume_count') : null,
          illustrators: contributors('illustrators'),
          colorists: contributors('colorists'),
          publisher: text('publisher'),
        };
    }
  }
  protected readonly invalidMetadata = signal<string | null>(null);

  protected clearMetadataError(field: string): void {
    if (this.invalidMetadata() === field) this.invalidMetadata.set(null);
  }

  private readonly draftWarnings = signal<FieldWarning[]>([]);
  private warningRequest = 0;
  private warningKey = '';

  protected warningsFor(field: string): FieldWarning[] {
    return this.draftWarnings().filter((warning) => warning.field === field);
  }

  protected warningLabel(code: WarningCode): string {
    return this.i18n.t(`catalog.warning.${code}`);
  }

  private localDate(): PartialDate {
    const now = new Date();
    return {
      precision: 'day',
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      day: now.getDate(),
    };
  }

  protected readonly checkTrackingWarnings = async (
    progress: TrackingProgress,
  ): Promise<string[]> => {
    const input = this.media()?.input;
    if (!input) return [];
    const warnings = await this.client.validateDraft({
      input,
      local_date: this.localDate(),
      progress,
    });
    return warnings
      .filter(({ code }) => code === 'progress_above_published')
      .map(({ field }) => field);
  };

  protected async validateWarnings(): Promise<void> {
    if (!this.newForm() && this.view !== 'edit') return;
    if (this.externalReview()?.preview.resolution.target) return;
    const details = this.details();
    const releaseDate = parsePartialDate(this.releaseDate);
    const endDate = this.showEndDate ? parsePartialDate(this.endDate) : null;
    const state =
      this.releaseState && this.allowedStates.includes(this.releaseState)
        ? this.releaseState
        : null;
    const date = this.localDate();
    // Only the inputs involved in advisory rules can invalidate this result.
    const counts = this.formFields
      .filter(({ key }) => key.endsWith('_count'))
      .map(({ key }) => this.values[key] ?? '');
    const key = JSON.stringify([
      this.type,
      this.publicationFormat,
      state,
      this.releaseDate,
      this.showEndDate && this.endDate,
      counts,
      date,
    ]);
    if (key === this.warningKey) return;
    this.warningKey = key;
    this.draftWarnings.set([]);
    const revision = ++this.warningRequest;
    if (!details || !state || (!releaseDate && !endDate && !counts.some(Boolean))) return;
    const input: MediaInput = {
      title: '_',
      original_title: null,
      description: null,
      release_date: releaseDate,
      end_date: endDate,
      release_state: state,
      genres: [],
      details,
    };
    try {
      const warnings = await this.client.validateDraft({ input, local_date: date, progress: null });
      if (revision === this.warningRequest) this.draftWarnings.set(warnings);
    } catch {
      if (revision === this.warningRequest) this.warningKey = '';
    }
  }

  protected readonly identityReview = signal<IdentityReview | null>(null);
  protected readonly confirmedRemoval = signal<string | null>(null);
  private identityDraft: string | null = null;
  protected readonly externalDeciding = signal(false);
  protected readonly decisionPanel = viewChild<ElementRef<HTMLElement>>('decisionPanel');

  protected openExternalDecision(): void {
    this.externalDeciding.set(true);
    this.focusDecision();
  }

  protected get candidates(): IdentityCandidate[] {
    const resolution = this.externalReview()?.preview.resolution;
    return resolution && !resolution.target
      ? resolution.candidates
      : (this.identityReview()?.candidates ?? []);
  }

  protected get removedFields(): string[] {
    const removed = new Set(this.identityReview()?.removed_fields ?? []);
    if (!this.showEndDate && this.endDate.trim()) removed.add('end_date');
    if (this.releaseState && !this.allowedStates.includes(this.releaseState))
      removed.add('release_state');
    const visible = new Set(this.formFields.map(({ key }) => key));
    for (const { key } of fields[this.type]) {
      if (!visible.has(key) && this.values[key]?.trim()) removed.add(key);
    }
    return [...removed].filter((key) => key !== 'progress_dormant');
  }

  protected removedFieldLabel(key: string): string {
    if (key === 'end_date') return this.i18n.t('catalog.endDate');
    if (key === 'release_state') return this.stateField(this.type);
    const field = fields[this.type].find((item) => item.key === key);
    return field ? this.i18n.t(field.label) : key;
  }

  protected returnToDraft(): void {
    this.identityReview.set(null);
    this.confirmedRemoval.set(null);
    this.identityDraft = null;
    this.externalDeciding.set(false);
    this.focusForm();
  }

  private focusDecision(): void {
    afterNextRender(() => this.decisionPanel()?.nativeElement.focus(), { injector: this.injector });
  }

  protected readonly coverEditor = viewChild(CoverEditor);
  protected readonly coverIgnored = signal(false);

  protected async save(decision?: IdentityDecision): Promise<void> {
    if (this.coverEditor()?.busy()) return;
    if (this.loading() || this.discardDecision || (this.view !== 'new' && this.view !== 'edit'))
      return;
    if (this.view === 'new' && !this.newForm()) return;
    const review = this.externalReview();
    const target = review?.preview.resolution.target;
    const selected =
      decision?.kind === 'reuse' ? this.candidates.find(({ id }) => id === decision.id) : undefined;
    if (decision?.kind === 'reuse' && !selected) return;
    if (!target && !selected && !this.validateNumericFields()) return;
    if (
      !selected &&
      !target &&
      this.episodeMode === 'minutes' &&
      (!/^\d+$/.test(this.episodeMinutes) ||
        Number(this.episodeMinutes) < 1 ||
        Number(this.episodeMinutes) > 2147483647)
    ) {
      this.errorMessage.set(() => this.i18n.t('catalog.episodeMinutesError'));
      return;
    }
    const draftDetails = this.details();
    const reuseDetails = review && selected && !draftDetails ? selected.details : null;
    const details = target?.details ?? draftDetails ?? reuseDetails;
    if (!details) {
      this.errorMessage.set(() => this.i18n.t('catalog.formatSelectionUnavailable'));
      return;
    }
    const releaseDate = parsePartialDate(this.releaseDate);
    const endDate =
      target || reuseDetails || !this.showEndDate ? null : parsePartialDate(this.endDate);
    if (
      (this.releaseDate && !releaseDate) ||
      (!target && !reuseDetails && this.showEndDate && this.endDate && !endDate)
    ) {
      this.invalidMetadata.set(this.releaseDate && !releaseDate ? 'release_date' : 'end_date');
      return;
    }
    const editing = this.view === 'edit';
    const id = this.media()?.id;
    if (editing && (!id || id !== this.route.snapshot.paramMap.get('id'))) return;
    const operation = this.sequence;
    const context = this.currentContextKey();
    this.savingDraft = true;
    const input: MediaInput = {
      title: this.title,
      original_title: this.originalTitle || null,
      description: target ? null : this.description || null,
      release_date: releaseDate,
      end_date: endDate,
      release_state:
        !reuseDetails && this.releaseState && this.allowedStates.includes(this.releaseState)
          ? this.releaseState
          : null,
      genres: target ? [] : this.selectedGenres,
      details,
    };
    const action: IdentityAction =
      editing && id
        ? { kind: 'edit', id }
        : { kind: this.library ? 'create_library' : 'create_catalog' };
    const expectedContext = this.native.activeContext();
    try {
      if (!input.title.trim()) {
        this.errorMessage.set(() => this.i18n.t('catalog.enterATitle'));
        const matchingDetails = this.matchingDetails()?.nativeElement;
        if (matchingDetails) {
          matchingDetails.open = true;
          this.matchingTitle()?.nativeElement.focus();
        }
        return;
      }
      const removalKey = this.draftSnapshot();
      if (
        this.removedFields.length &&
        decision?.kind !== 'reuse' &&
        this.confirmedRemoval() !== removalKey
      ) {
        this.confirmedRemoval.set(removalKey);
        this.focusDecision();
        return;
      }
      if (review) {
        await this.saveExternal(review, input, decision);
        return;
      }
      this.loading.set(true);
      this.errorMessage.set(null);
      const previous = this.identityReview();
      if (previous || (editing && decision)) {
        const request = { action, input, expected: expectedContext };
        const snapshot = this.draftSnapshot();
        if (!previous || !decision || this.identityDraft !== snapshot) {
          const fresh = await this.client.reviewIdentity(request);
          if (operation !== this.sequence || context !== this.currentContextKey()) return;
          this.identityReview.set(fresh);
          this.identityDraft = snapshot;
          if (!decision || previous || fresh.candidates.length || fresh.removed_fields.length) {
            this.focusDecision();
            return;
          }
        }
        const token = this.identityReview()?.token;
        if (!token || !decision) return;
        const libraryCover = this.coverEditor()?.libraryCover();
        const catalogCover = this.coverEditor()?.change();
        const cover: ConfirmIdentityCover | undefined =
          decision.kind === 'reuse'
            ? undefined
            : action.kind === 'create_library'
              ? libraryCover && { kind: 'library', cover: libraryCover }
              : catalogCover && { kind: 'catalog', cover: catalogCover };
        const result = await this.client.confirmIdentity({
          ...request,
          token,
          decision,
          ...(cover ? { cover } : {}),
          ...(this.draftSagaChanges() ? { sagas: this.draftSagaChanges() } : {}),
        });
        if (operation !== this.sequence || context !== this.currentContextKey()) return;
        this.markDraftSaved();
        await this.router.navigate([this.listPath, result.id], {
          queryParamsHandling: 'preserve',
          info:
            action.kind === 'edit'
              ? undefined
              : action.kind === 'create_library'
                ? 'library:' +
                  (selected ? (selected.in_my_library ? 'already_present' : 'reused') : 'created')
                : selected
                  ? 'catalog:reused'
                  : 'created',
        });
        return;
      }
      if (this.library && !editing) {
        const expected = this.native.activeContext();
        if (!expected || context !== this.contextKey) return;
        const cover = this.coverEditor()?.libraryCover();
        const sagas = this.draftSagaChanges();
        const result = await (sagas
          ? this.client.createAndAdd(input, expected, cover, sagas)
          : cover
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
      const sagas = this.draftSagaChanges();
      const result = editing
        ? await (sagas
            ? this.client.update(id!, input, cover, sagas)
            : cover
              ? this.client.update(id!, input, cover)
              : this.client.update(id!, input))
        : await (sagas
            ? this.client.create(input, cover?.kind === 'replace' ? cover : undefined, sagas)
            : cover?.kind === 'replace'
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
      if (operation !== this.sequence || context !== this.currentContextKey()) return;
      const code = ipcErrorCode(e);
      if (code === 'review_required' || code === 'review_expired') {
        try {
          const fresh = await this.client.reviewIdentity({
            action,
            input,
            expected: expectedContext,
          });
          if (operation !== this.sequence || context !== this.currentContextKey()) return;
          this.identityReview.set(fresh);
          this.identityDraft = this.draftSnapshot();
          this.confirmedRemoval.set(this.identityDraft);
          this.focusDecision();
        } catch (error) {
          if (operation === this.sequence && context === this.currentContextKey()) this.fail(error);
        }
      } else {
        this.fail(e);
      }
    } finally {
      this.savingDraft = false;
      if (operation === this.sequence) this.loading.set(false);
    }
  }

  private markDraftSaved(): void {
    this.draftBaseline = this.draftSnapshot();
    this.savingDraft = false;
  }

  private async saveExternal(
    review: ExternalReview,
    input: MediaInput,
    decision?: IdentityDecision,
    sagaId?: string,
  ): Promise<void> {
    if (this.confirmationSuspended()) return;
    const operation = this.sequence;
    const context = this.currentContextKey();
    if (context !== this.contextKey) return;
    const current = () => operation === this.sequence && context === this.currentContextKey();
    const stagedCover = this.stagedReviewCover(review);
    const cover =
      decision?.kind !== 'reuse' &&
      stagedCover &&
      this.canApplyReviewCover(review, stagedCover.scope)
        ? stagedCover
        : undefined;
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
        ...(decision ? { decision } : {}),
        ...(sagaId ? { saga_id: sagaId } : {}),
        ...(this.draftSagaChanges() ? { sagas: this.draftSagaChanges() } : {}),
        ...(cover ? { cover } : {}),
      });
      if (!current()) return;
      if (result.kind === 'choose_saga') {
        this.externalSagaChoice.set({ review, input, decision, candidates: result.candidates });
        return;
      }
      this.externalSagaChoice.set(null);
      if (result.kind === 'reconfirm') {
        this.externalReview.set({ ...review, preview: result.preview });
        this.externalDeciding.set(
          result.preview.resolution.candidates.length > 0 && !result.preview.resolution.target,
        );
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
      const path = review.destination.kind === 'library' ? '/library' : '/catalog';
      await this.router.navigate([path, result.media.id], {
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

  protected chooseExternalSaga(id: string): void {
    const choice = this.externalSagaChoice();
    if (choice) void this.saveExternal(choice.review, choice.input, choice.decision, id);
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
        (item) => item.key === error.field && item.kind === 'integer',
      );
      if (field) {
        this.numericErrors.set({ [field.key]: field });
        return;
      }
      if (
        typeof error.field === 'string' &&
        (this.formFields.some(({ key }) => key === error.field) ||
          [
            'title',
            'original_title',
            'release_date',
            'end_date',
            'release_state',
            'description',
          ].includes(error.field))
      ) {
        this.invalidMetadata.set(error.field);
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
          : code === 'review_required' || code === 'review_expired'
            ? this.i18n.t('catalog.decisionUnavailable')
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
