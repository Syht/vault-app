import {
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NavigationStart, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { formatCalendarDate } from '../i18n/formats';
import { I18n } from '../i18n/i18n';
import type {
  CatalogPage,
  ExternalDestination,
  ExternalPreview,
  ExternalProvider,
  ExternalSearchCandidate,
  ExternalSearchResult,
  LibraryAddResult,
  Media,
  MediaType,
  MetadataLanguage,
  ProviderCapabilities,
} from '../native/generated/contracts';
import { NativeClient } from '../native/native-client';
import { CatalogClient } from './catalog-client';
import { CoverClient } from './cover-client';
import { coverCredit, providerLabels } from './external-display';
import { discoveryFeedback } from './external-feedback';
import { MAX_TITLE_CHARACTERS, mediaLabel, primaryMetadata } from './media-display';
import { MediaPortrait } from './media-portrait';

export type ExternalReview = { preview: ExternalPreview; destination: ExternalDestination };
type LocalSearch = { title: string; type: MediaType; context: string };
type Feedback = (i18n: I18n) => string;

@Component({
  selector: 'app-work-discovery',
  imports: [MediaPortrait, RouterLink],
  templateUrl: './work-discovery.html',
  styleUrl: './work-discovery.scss',
})
export class WorkDiscovery implements OnDestroy {
  readonly library = input.required<boolean>();
  readonly types = input.required<readonly MediaType[]>();
  readonly formOpen = input(false);
  readonly enrichment = input<{
    id: string;
    title: string;
    type: MediaType;
    provider: ExternalProvider | null;
  }>();
  readonly manual = output<{ title: string; type: MediaType }>();
  readonly added = output<{ result: LibraryAddResult; interrupted: boolean }>();
  readonly review = output<ExternalReview>();
  readonly providerSelected = output<ExternalProvider>();
  private readonly native = inject(NativeClient);
  private readonly covers = inject(CoverClient);
  private readonly catalog = inject(CatalogClient);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  protected readonly i18n = inject(I18n);
  private readonly context = computed(() => JSON.stringify(this.native.activeContext()));
  private readonly queryInput = viewChild<ElementRef<HTMLInputElement>>('queryInput');
  private readonly editionHeading = viewChild<ElementRef<HTMLElement>>('editionHeading');
  private readonly localRequest = computed<LocalSearch | null>(() => {
    if (this.enrichment()) return null;
    const title = this.title().trim();
    return title && !this.titleTooLong()
      ? { title, type: this.type(), context: this.context() }
      : null;
  });
  private readonly localResult = signal<{
    request: LocalSearch;
    data: CatalogPage | null;
  } | null>(null);
  protected readonly local = computed(() => {
    const result = this.localResult();
    return result?.request === this.localRequest() ? result : null;
  });
  protected readonly title = signal('');
  protected readonly maxTitleCharacters = MAX_TITLE_CHARACTERS;
  protected readonly titleTooLong = computed(
    () => [...this.title().trim()].length > MAX_TITLE_CHARACTERS,
  );
  protected readonly type = signal<MediaType>('BOOK');
  private readonly providerCapabilities = signal<ProviderCapabilities[]>([]);
  private readonly mediaCapabilities = computed(() =>
    this.providerCapabilities().find(({ media_type }) => media_type === this.type()),
  );
  protected readonly availableProviders = computed(
    () => this.mediaCapabilities()?.available_providers ?? [],
  );
  protected readonly providerLabels = providerLabels;
  protected readonly coverCredit = coverCredit;
  private readonly temporaryProvider = signal<ExternalProvider | null>(null);
  protected readonly providerId = computed(() => {
    const chosen =
      this.temporaryProvider() ??
      this.enrichment()?.provider ??
      this.mediaCapabilities()?.default_provider;
    return chosen && this.availableProviders().includes(chosen) ? chosen : null;
  });
  protected readonly provider = computed(() => {
    const provider = this.providerId();
    return provider ? providerLabels[provider] : '';
  });
  protected readonly primaryMetadata = primaryMetadata;
  protected readonly mediaLabel = mediaLabel;
  protected readonly external = signal<ExternalSearchResult | null>(null);
  protected readonly publicationYear = signal('');
  protected readonly publicationYears = computed(() => {
    const years = this.external()?.candidates.flatMap(({ first_publish_year }) =>
      first_publish_year === null ? [] : [first_publish_year],
    );
    return [...new Set(years)].sort((left, right) => right - left);
  });
  protected readonly filteredCandidates = computed(() => {
    const candidates = this.external()?.candidates ?? [];
    const year = this.publicationYear();
    return year
      ? candidates.filter(({ first_publish_year }) => String(first_publish_year) === year)
      : candidates;
  });
  protected readonly supportsEditions = computed(
    () => this.type() === 'BOOK' && this.providerId() === 'open_library',
  );
  protected readonly searching = computed(() => this.searchesInFlight().has(this.searchKey()));
  private readonly searchFeedback = signal<Feedback | null>(null);
  protected readonly externalError = computed(() => this.searchFeedback()?.(this.i18n) ?? '');
  protected readonly selected = signal<ExternalSearchCandidate | null>(null);
  protected readonly editionId = signal('');
  protected readonly customEdition = signal(false);
  protected readonly previewing = signal(false);
  private readonly previewFeedback = signal<Feedback | null>(null);
  protected readonly previewError = computed(() => this.previewFeedback()?.(this.i18n) ?? '');
  protected readonly adding = signal<string | null>(null);
  private readonly addFeedback = signal<Feedback | null>(null);
  protected readonly addError = computed(() => this.addFeedback()?.(this.i18n) ?? '');
  private searchRequest = 0;
  private searchLanguage: MetadataLanguage | undefined;
  private returnToResults: { id: string; top: number } | null = null;
  private readonly searchesInFlight = signal(new Set<string>());
  private readonly searchKey = computed(() =>
    JSON.stringify([
      this.type(),
      this.title().trim(),
      this.context(),
      this.library(),
      this.providerId(),
      this.native.discoveryPreferencesRevision(),
    ]),
  );
  private previewRequest = 0;
  private addRequest = 0;
  private addInterrupted = false;

  constructor() {
    effect(() => {
      const enrichment = this.enrichment();
      if (enrichment) {
        this.title.set(enrichment.title);
        this.type.set(enrichment.type);
      }
    });
    effect((cleanup) => {
      this.native.discoveryPreferencesRevision();
      untracked(() => {
        this.clearExternal();
        this.temporaryProvider.set(null);
        this.providerCapabilities.set([]);
      });
      let active = true;
      void this.native.listProviderCapabilities().then(
        (entries) => {
          if (active) this.providerCapabilities.set(entries);
        },
        () => undefined,
      );
      cleanup(() => {
        active = false;
      });
    });
    effect((cleanup) => {
      const request = this.localRequest();
      if (!request) return;
      let active = true;
      const publish = (data: CatalogPage | null) => {
        if (active && request === this.localRequest()) this.localResult.set({ request, data });
      };
      const timer = setTimeout(() => {
        void this.catalog
          .list({
            title: request.title,
            media_type: request.type,
            release_state: null,
            missing_release_state: false,
            genre: null,
            page: 0,
            size: 12,
          })
          .then(publish, () => publish(null));
      }, 250);
      cleanup(() => {
        active = false;
        clearTimeout(timer);
      });
    });
    effect(() => {
      this.context();
      this.library();
      this.resetRequests();
    });
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart && !this.formOpen()) {
        this.clearExternal();
        this.addFeedback.set(null);
        // A cancelled departure must not discard an outstanding library write.
        this.addInterrupted = true;
      }
    });
  }

  private resetRequests(): void {
    this.clearExternal();
    this.addRequest++;
    this.adding.set(null);
    this.addFeedback.set(null);
  }

  ngOnDestroy(): void {
    this.covers.cancelThumbnails();
    this.searchRequest++;
    this.previewRequest++;
    this.addRequest++;
  }

  focusTitle(): void {
    afterNextRender(
      () => {
        const previous = this.returnToResults;
        this.returnToResults = null;
        const candidate = previous && document.getElementById(previous.id);
        if (candidate) {
          candidate.focus({ preventScroll: true });
          window.scrollTo({ top: previous.top, behavior: 'instant' });
        } else {
          this.queryInput()?.nativeElement.focus();
        }
      },
      { injector: this.injector },
    );
  }

  protected changeTitle(title: string): void {
    const changed = title.trim() !== this.title().trim();
    this.title.set(title);
    if (changed) {
      this.clearExternal();
      this.addFeedback.set(null);
    }
  }

  protected changeType(type: MediaType): void {
    if (type === this.type()) return;
    this.type.set(type);
    this.publicationYear.set('');
    this.temporaryProvider.set(null);
    this.clearExternal();
    this.addFeedback.set(null);
  }

  protected changeProvider(value: string): void {
    const provider = this.availableProviders().find((candidate) => candidate === value);
    if (!provider || provider === this.providerId()) return;
    this.temporaryProvider.set(provider);
    this.clearExternal();
    this.providerSelected.emit(provider);
  }

  protected createManually(): void {
    this.clearExternal();
    this.manual.emit({ title: this.title(), type: this.type() });
  }

  protected changePublicationYear(value: string): void {
    this.publicationYear.set(value);
    this.clearPreview();
  }

  protected async search(page?: number): Promise<void> {
    if (page === undefined) this.covers.cancelThumbnails();
    const query = this.title().trim();
    const media_type = this.type();
    const provider = this.providerId();
    if (!query || this.titleTooLong() || !provider || this.searching()) return;
    const label = providerLabels[provider];
    const key = this.searchKey();
    this.searchesInFlight.update((keys) => new Set(keys).add(key));
    const request = ++this.searchRequest;
    const current = () => request === this.searchRequest && key === this.searchKey();
    this.searchFeedback.set(null);
    try {
      const interface_language =
        (page === undefined ? undefined : this.searchLanguage) ?? this.i18n.language();
      const results = await this.native.searchExternal({
        media_type,
        query,
        interface_language,
        provider,
        ...(page !== undefined ? { page } : {}),
      });
      if (current()) {
        this.searchLanguage = interface_language;
        const existing = page === undefined ? null : this.external();
        if (existing) {
          const ids = new Set(existing.candidates.map(({ reference }) => reference.external_id));
          this.external.set({
            ...results,
            candidates: [
              ...existing.candidates,
              ...results.candidates.filter(({ reference }) => !ids.has(reference.external_id)),
            ],
          });
          return;
        }
        const selected = this.selected();
        if (selected) {
          const replacement = results.candidates.find(
            (candidate) => candidate.reference.external_id === selected.reference.external_id,
          );
          if (replacement) this.selected.set(replacement);
          else this.clearPreview();
        }
        this.external.set(results);
      }
    } catch (error: unknown) {
      if (current()) {
        this.searchFeedback.set(
          discoveryFeedback(error, label) ??
            ((i18n) => i18n.t('discovery.error.search', { provider: label })),
        );
      }
    } finally {
      this.searchesInFlight.update((keys) => new Set([...keys].filter((value) => value !== key)));
    }
  }

  protected select(candidate: ExternalSearchCandidate): void {
    this.covers.cancelThumbnails();
    if (!this.supportsEditions() && this.selected() === candidate) {
      void this.preview();
      return;
    }
    if (this.selected() === candidate) {
      this.closeEdition();
      return;
    }
    this.clearPreview();
    this.selected.set(candidate);
    if (!this.supportsEditions()) {
      void this.preview();
      return;
    }
    afterNextRender(() => this.editionHeading()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  protected closeEdition(): void {
    const candidate = this.selected();
    if (!candidate) return;
    this.clearPreview();
    afterNextRender(
      () => document.getElementById(`external-${candidate.reference.external_id}`)?.focus(),
      { injector: this.injector },
    );
  }

  protected changeEdition(value: string): void {
    this.editionId.set(value);
    this.previewRequest++;
    this.previewing.set(false);
    this.previewFeedback.set(null);
  }

  protected chooseEdition(value: string): void {
    this.customEdition.set(value === 'custom');
    this.changeEdition(value === 'custom' ? '' : value);
  }

  protected async preview(): Promise<void> {
    const candidate = this.selected();
    const media_type = this.type();
    const provider = this.provider();
    if (!candidate || !provider || this.previewing()) return;
    const expected = this.native.activeContext();
    if (this.library() && !expected) return;
    const enrichment = this.enrichment();
    const destination: ExternalDestination = enrichment
      ? { kind: 'enrichment', media_id: enrichment.id }
      : expected
        ? { kind: 'library', expected }
        : { kind: 'catalog' };
    const request = ++this.previewRequest;
    const context = this.context();
    const current = () => request === this.previewRequest && context === this.context();
    this.previewing.set(true);
    this.previewFeedback.set(null);
    try {
      const result = await this.native.previewExternal({
        media_type,
        interface_language: this.i18n.language(),
        reference: candidate.reference,
        edition_id: this.supportsEditions() ? this.editionId().trim() || null : null,
        destination,
      });
      if (current()) {
        this.returnToResults = {
          id: `external-${candidate.reference.external_id}`,
          top: window.scrollY,
        };
        this.review.emit({ preview: result, destination });
      }
    } catch (error: unknown) {
      if (current()) {
        this.previewFeedback.set(
          discoveryFeedback(error, provider) ?? ((i18n) => i18n.t('discovery.error.preview')),
        );
      }
    } finally {
      if (current()) this.previewing.set(false);
    }
  }

  protected candidateMetadata(candidate: ExternalSearchCandidate): string {
    const language = this.i18n.language();
    const published = candidate.first_publish_year;
    const year = published === null ? null : formatCalendarDate(String(published), language);
    const credits = new Intl.ListFormat(language).format(candidate.authors);
    const metadata =
      candidate.reference.provider === 'open_library' ? [credits, year] : [year, credits];
    return metadata.filter((value) => value !== null && value !== '').join(' · ');
  }

  protected async add(item: Media): Promise<void> {
    const expected = this.native.activeContext();
    const query = this.localRequest();
    if (!this.library() || !expected || item.in_my_library || this.adding() || !query) return;
    const request = ++this.addRequest;
    this.addInterrupted = false;
    const current = () => request === this.addRequest && query === this.localRequest();
    this.adding.set(item.id);
    this.addFeedback.set(null);
    try {
      const result = await this.catalog.add(item.id, expected);
      if (current() && !this.formOpen())
        this.added.emit({ result, interrupted: this.addInterrupted });
    } catch (error: unknown) {
      if (current())
        this.addFeedback.set(discoveryFeedback(error) ?? ((i18n) => i18n.t('discovery.error.add')));
    } finally {
      if (request === this.addRequest) this.adding.set(null);
    }
  }

  private clearExternal(): void {
    this.covers.cancelThumbnails();
    this.searchRequest++;
    this.external.set(null);
    this.searchFeedback.set(null);
    this.clearPreview();
  }

  private clearPreview(): void {
    this.previewRequest++;
    this.previewing.set(false);
    this.previewFeedback.set(null);
    this.selected.set(null);
    this.editionId.set('');
    this.customEdition.set(false);
  }
}
