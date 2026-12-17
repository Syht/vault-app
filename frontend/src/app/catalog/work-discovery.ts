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
  ExternalSearchCandidate,
  ExternalSearchResult,
  Media,
  MediaType,
} from '../native/generated/contracts';
import { NativeClient } from '../native/native-client';
import { CatalogClient } from './catalog-client';
import { discoveryProvider, providerLabels } from './external-display';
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
  readonly manual = output<{ title: string; type: MediaType }>();
  readonly review = output<ExternalReview>();
  private readonly native = inject(NativeClient);
  private readonly catalog = inject(CatalogClient);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  protected readonly i18n = inject(I18n);
  private readonly context = computed(() => JSON.stringify(this.native.activeContext()));
  private readonly queryInput = viewChild<ElementRef<HTMLInputElement>>('queryInput');
  private readonly editionHeading = viewChild<ElementRef<HTMLElement>>('editionHeading');
  private readonly localRequest = computed<LocalSearch | null>(() => {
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
  protected readonly provider = computed(() => {
    const provider = discoveryProvider(this.type());
    return providerLabels[provider];
  });
  protected readonly primaryMetadata = primaryMetadata;
  protected readonly mediaLabel = mediaLabel;
  protected readonly external = signal<ExternalSearchResult | null>(null);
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
  private readonly searchesInFlight = signal(new Set<string>());
  private readonly searchKey = computed(() =>
    JSON.stringify([this.type(), this.title().trim(), this.context(), this.library()]),
  );
  private previewRequest = 0;
  private addRequest = 0;

  constructor() {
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
      if (event instanceof NavigationStart && !this.formOpen()) this.resetRequests();
    });
  }

  private resetRequests(): void {
    this.clearExternal();
    this.addRequest++;
    this.adding.set(null);
    this.addFeedback.set(null);
  }

  ngOnDestroy(): void {
    this.searchRequest++;
    this.previewRequest++;
    this.addRequest++;
  }

  focusTitle(): void {
    afterNextRender(() => this.queryInput()?.nativeElement.focus(), { injector: this.injector });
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
    this.clearExternal();
    this.addFeedback.set(null);
  }

  protected createManually(): void {
    this.clearExternal();
    this.manual.emit({ title: this.title(), type: this.type() });
  }

  protected async search(): Promise<void> {
    const query = this.title().trim();
    const media_type = this.type();
    const provider = this.provider();
    if (!query || this.titleTooLong() || !provider || this.searching()) return;
    const context = this.context();
    const library = this.library();
    const key = this.searchKey();
    this.searchesInFlight.update((keys) => new Set(keys).add(key));
    const request = ++this.searchRequest;
    const current = () =>
      request === this.searchRequest && context === this.context() && library === this.library();
    this.searchFeedback.set(null);
    try {
      const results = await this.native.searchExternal({ media_type, query });
      if (current()) {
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
          discoveryFeedback(error, provider) ??
            ((i18n) => i18n.t('discovery.error.search', { provider })),
        );
      }
    } finally {
      this.searchesInFlight.update((keys) => new Set([...keys].filter((value) => value !== key)));
    }
  }

  protected select(candidate: ExternalSearchCandidate): void {
    if (this.type() !== 'BOOK' && this.selected() === candidate) {
      void this.preview();
      return;
    }
    if (this.selected() === candidate) {
      this.closeEdition();
      return;
    }
    this.clearPreview();
    this.selected.set(candidate);
    if (this.type() !== 'BOOK') {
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
    const destination: ExternalDestination =
      this.library() && expected ? { kind: 'library', expected } : { kind: 'catalog' };
    const request = ++this.previewRequest;
    const context = this.context();
    const current = () => request === this.previewRequest && context === this.context();
    this.previewing.set(true);
    this.previewFeedback.set(null);
    try {
      const result = await this.native.previewExternal({
        media_type,
        reference: candidate.reference,
        edition_id: media_type === 'BOOK' ? this.editionId().trim() || null : null,
        destination,
      });
      if (current()) this.review.emit({ preview: result, destination });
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
    const metadata = {
      open_library: [credits, year],
      tvmaze: [year],
      wikidata: [year, credits],
    };
    return metadata[candidate.reference.provider]
      .filter((value) => value !== null && value !== '')
      .join(' · ');
  }

  protected async add(item: Media): Promise<void> {
    const expected = this.native.activeContext();
    const query = this.localRequest();
    if (!this.library() || !expected || item.in_my_library || this.adding() || !query) return;
    const request = ++this.addRequest;
    const current = () => request === this.addRequest && query === this.localRequest();
    this.adding.set(item.id);
    this.addFeedback.set(null);
    try {
      const result = await this.catalog.add(item.id, expected);
      if (current()) {
        await this.router.navigate(['/library', result.media.id], {
          info: `library:${result.outcome}`,
          queryParamsHandling: 'preserve',
        });
      }
    } catch (error: unknown) {
      if (current())
        this.addFeedback.set(discoveryFeedback(error) ?? ((i18n) => i18n.t('discovery.error.add')));
    } finally {
      if (request === this.addRequest) this.adding.set(null);
    }
  }

  private clearExternal(): void {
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
