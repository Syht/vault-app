import { combineLatest, Subscription } from 'rxjs';
import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, NavigationStart, Router, RouterLink } from '@angular/router';
import type {
  CatalogPage,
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

type Field = {
  key: string;
  label: string;
  kind?: 'integer' | 'decimal' | 'enum';
  options?: readonly string[];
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
        untracked(() => void this.loadRoute(false));
      }
    });
  }
  private readonly client = inject(CatalogClient);
  private readonly host = inject(ElementRef<HTMLElement>);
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
  protected releaseState: ReleaseState = 'UPCOMING';
  protected type: MediaType = 'BOOK';
  protected selectedGenres: string[] = [];
  protected values: Record<string, string> = {};
  protected readonly numericErrors = signal<Record<string, string>>({});
  private readonly badNumericInputs = new Set<string>();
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
      .catch(() => this.error.set('Could not load genres.'));
    this.subscriptions.add(
      this.router.events.subscribe((event) => {
        if (event instanceof NavigationStart) {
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
  protected label(value: string): string {
    if (value === 'SCI-FI') return 'Sci-Fi';
    return value
      .toLowerCase()
      .replaceAll('_', ' ')
      .replace(/(^|[ -])[a-z]/g, (start) => start.toUpperCase());
  }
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
  protected primaryMetadata(details: MediaDetails): string | null {
    switch (details.media_type) {
      case 'BOOK':
        return details.author;
      case 'FILM':
        return details.director ? `Directed by ${details.director}` : null;
      case 'SERIES':
        return details.showrunner;
      case 'ANIME':
        return details.studio;
      case 'MANGA':
        return details.mangaka;
      case 'COMICS':
        return details.scenarist;
    }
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
    this.genreSearch = '';
    const seq = ++this.sequence;
    const context = this.currentContextKey();
    const current = () => seq === this.sequence && context === this.currentContextKey();
    if (this.view === 'new') {
      this.reset();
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
          if (this.view === 'edit') this.fromMedia(result);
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
  private number(key: string): number | null {
    const v = this.values[key]?.trim();
    if (!v) return null;
    return Number(v);
  }
  private text(key: string): string | null {
    return this.values[key]?.trim() || null;
  }
  private details(): MediaDetails {
    switch (this.type) {
      case 'BOOK':
        return {
          media_type: 'BOOK',
          author: this.text('author'),
          edition: this.text('edition'),
          page_count: this.number('page_count'),
        };
      case 'FILM':
        return {
          media_type: 'FILM',
          director: this.text('director'),
          duration: this.number('duration'),
          box_office: this.text('box_office'),
          budget: this.text('budget'),
          saga: this.text('saga'),
        };
      case 'SERIES':
        return {
          media_type: 'SERIES',
          seasons_count: this.number('seasons_count'),
          episodes_count: this.number('episodes_count'),
          showrunner: this.text('showrunner'),
          network: this.text('network'),
          episode_format: this.text('episode_format') as EpisodeFormat | null,
        };
      case 'ANIME':
        return {
          media_type: 'ANIME',
          studio: this.text('studio'),
          episodes_count: this.number('episodes_count'),
          adapted_from: this.text('adapted_from') as AdaptedFrom | null,
        };
      case 'MANGA':
        return {
          media_type: 'MANGA',
          mangaka: this.text('mangaka'),
          illustrator: this.text('illustrator'),
          chapters_count: this.number('chapters_count'),
          volume_count: this.number('volume_count'),
          demographic: this.text('demographic') as Demographic | null,
        };
      case 'COMICS':
        return {
          media_type: 'COMICS',
          scenarist: this.text('scenarist'),
          volume_count: this.number('volume_count'),
          illustrator: this.text('illustrator'),
          colorist: this.text('colorist'),
          publisher: this.text('publisher'),
        };
    }
  }
  protected readonly coverEditor = viewChild(CoverEditor);
  protected readonly coverIgnored = signal(false);

  protected async save(): Promise<void> {
    if (this.coverEditor()?.busy()) return;
    if (this.loading() || (this.view !== 'new' && this.view !== 'edit')) return;
    if (!this.validateNumericFields()) return;
    const editing = this.view === 'edit';
    const id = this.media()?.id;
    if (editing && (!id || id !== this.route.snapshot.paramMap.get('id'))) return;
    const operation = this.sequence;
    const context = this.currentContextKey();
    try {
      const input: MediaInput = {
        title: this.title,
        description: this.description || null,
        release_date: this.releaseDate || null,
        end_date: this.endDate || null,
        release_state: this.releaseState,
        genres: this.selectedGenres,
        details: this.details(),
      };
      if (!input.title.trim()) {
        this.error.set('Enter a title.');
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
