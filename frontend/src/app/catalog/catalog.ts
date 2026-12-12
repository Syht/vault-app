import { combineLatest, Subscription } from 'rxjs';
import { Component, ElementRef, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, NavigationStart, Router, RouterLink } from '@angular/router';
import type {
  CatalogPage,
  CatalogQuery,
  Media,
  MediaDetails,
  MediaInput,
  MediaType,
  ReleaseState,
  EpisodeFormat,
  AdaptedFrom,
  Demographic,
} from '../native/generated/contracts';
import { PendingIndicator } from '../pending-indicator';
import { MediaPortrait } from './media-portrait';
import { CatalogClient } from './catalog-client';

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
  imports: [RouterLink, PendingIndicator, MediaPortrait],
  templateUrl: './catalog.html',
  styleUrl: './catalog.scss',
})
export class Catalog implements OnInit, OnDestroy {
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
  protected grid = true;
  protected filtersOpen = false;
  protected genreSearch = '';
  protected query: CatalogQuery = {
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
  private sequence = 0;
  private titleTimer?: ReturnType<typeof setTimeout>;
  private readonly subscriptions = new Subscription();
  ngOnInit(): void {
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
    return [this.query.media_type, this.query.release_state, this.query.genre].filter(Boolean)
      .length;
  }
  protected clearFilters(): void {
    if (this.filterCount === 0) return;
    this.results.set(null);
    this.query = { ...this.query, media_type: null, release_state: null, genre: null, page: 0 };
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
    key: 'title' | 'media_type' | 'release_state' | 'genre',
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
    this.grid = grid;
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
    return this.router.navigate(['/catalog'], { queryParams: { ...this.query }, replaceUrl });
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
      media_type: types.find((t) => t === p.get('media_type')) ?? null,
      release_state: states.find((s) => s === p.get('release_state')) ?? null,
      genre: p.get('genre'),
      page: Math.min(adjustedPage, Math.floor(2147483647 / size)),
      size,
    };
    this.searchText.set(this.query.title ?? '');
  }
  private async loadRoute(): Promise<void> {
    const path = this.route.snapshot.routeConfig?.path;
    this.view =
      path === 'catalog/new'
        ? 'new'
        : path === 'catalog/:id/edit'
          ? 'edit'
          : path === 'catalog/:id'
            ? 'detail'
            : 'list';
    this.error.set('');
    this.created =
      this.view === 'detail' && this.router.lastSuccessfulNavigation()?.extras.info === 'created';
    this.media.set(null);
    this.genreSearch = '';
    const seq = ++this.sequence;
    if (this.view === 'new') {
      this.reset();
      return;
    }
    this.loading.set(true);
    try {
      if (this.view === 'list') {
        this.results.set(null);
        this.readQuery();
        const result = await this.client.list(this.query);
        if (seq === this.sequence) {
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
        if (seq === this.sequence) {
          this.media.set(result);
          if (this.view === 'edit') this.fromMedia(result);
        }
      }
    } catch (e: unknown) {
      if (seq === this.sequence) this.fail(e);
    } finally {
      if (seq === this.sequence) this.loading.set(false);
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
    for (const f of fields[this.type]) {
      const val = (v.details as unknown as Record<string, unknown>)[f.key];
      this.values[f.key] = val === null || val === undefined ? '' : String(val);
    }
  }
  protected setType(v: string): void {
    if (this.view === 'new' && types.includes(v as MediaType)) {
      this.type = v as MediaType;
      this.values = {};
    }
  }
  protected setValue(key: string, event: Event): void {
    this.values[key] = (event.target as HTMLInputElement).value;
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
    if (!/^-?\d+$/.test(v)) throw new Error('Invalid integer');
    const n = Number(v);
    if (!Number.isInteger(n) || n < -2147483648 || n > 2147483647)
      throw new Error('Invalid integer');
    return n;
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
  protected async save(): Promise<void> {
    if (this.loading() || (this.view !== 'new' && this.view !== 'edit')) return;
    const editing = this.view === 'edit';
    const id = this.media()?.id;
    if (editing && (!id || id !== this.route.snapshot.paramMap.get('id'))) return;
    const operation = this.sequence;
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
      const result = editing
        ? await this.client.update(id!, input)
        : await this.client.create(input);
      if (operation === this.sequence)
        await this.router.navigate(['/catalog', result.id], {
          queryParamsHandling: 'preserve',
          info: editing ? undefined : 'created',
        });
    } catch (e: unknown) {
      if (operation === this.sequence) this.fail(e);
    } finally {
      if (operation === this.sequence) this.loading.set(false);
    }
  }
  protected async remove(dialog: HTMLDialogElement): Promise<void> {
    const id = this.media()?.id;
    if (!id || this.loading()) return;
    const operation = this.sequence;
    dialog.close();
    this.loading.set(true);
    try {
      await this.client.delete(id);
      if (operation === this.sequence)
        await this.router.navigate(['/catalog'], { queryParamsHandling: 'preserve' });
    } catch (e: unknown) {
      if (operation === this.sequence) this.fail(e);
    } finally {
      if (operation === this.sequence) this.loading.set(false);
    }
  }
  private fail(error: unknown): void {
    const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null;
    this.error.set(
      code === 'duplicate_media'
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
