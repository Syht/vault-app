import { Location } from '@angular/common';
import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { formatCalendarDate, formatNumber } from '../i18n/formats';
import { I18n } from '../i18n/i18n';
import { ipcErrorCode } from '../i18n/ipc-error';
import type {
  EnrichmentField,
  EnrichmentMode,
  EnrichmentSelection,
  ExternalFieldCode,
  ExternalPreview,
  ExternalProvider,
  ExternalReference,
  ExternalSource,
  IdentityReview,
  Media,
  MediaType,
  RebindExternalPreviewRequest,
  ReleaseState,
} from '../native/generated/contracts';
import { NativeClient } from '../native/native-client';
import { CatalogClient } from './catalog-client';
import { CoverClient } from './cover-client';
import {
  coverCredit,
  externalFieldLabel,
  offersProviderCover,
  providerLabels,
} from './external-display';
import { discoveryError } from './external-feedback';
import { mediaLabel, publicationLabel } from './media-display';
import { MediaPortrait } from './media-portrait';
import { ExternalReview, WorkDiscovery } from './work-discovery';

type ProposedCover = { url: string; token: string; credit: string | null };

function selectable(field: EnrichmentField): boolean {
  return field.difference !== 'identical' && field.difference !== 'unavailable';
}

function defaults(field: EnrichmentField): boolean {
  return field.difference === 'missing' || field.difference === 'more_precise';
}

@Component({
  imports: [MediaPortrait, WorkDiscovery, RouterLink],
  templateUrl: './work-enrichment.html',
  styleUrl: './work-enrichment.scss',
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
})
export class WorkEnrichment implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly native = inject(NativeClient);
  private readonly catalog = inject(CatalogClient);
  private readonly covers = inject(CoverClient);
  protected readonly i18n = inject(I18n);
  protected readonly fieldLabel = externalFieldLabel;
  protected readonly mediaLabel = mediaLabel;
  protected readonly selectable = selectable;
  private readonly mediaId = this.route.snapshot.paramMap.get('id') ?? '';
  protected readonly returnPath = [
    '/',
    ...this.route.snapshot.url.slice(0, -1).map((part) => part.path),
  ];
  protected readonly returnState = (inject(Location).getState() ?? {}) as {
    randomListScroll?: number;
  };
  protected readonly work = signal<Media | null>(null);
  protected readonly provider = signal<ExternalProvider | null>(null);
  protected readonly preview = signal<ExternalPreview | null>(null);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly expired = signal(false);
  protected readonly showUnchanged = signal(false);
  protected readonly coverError = signal(false);
  protected readonly cover = signal<ProposedCover | null>(null);
  protected readonly useCover = signal(false);
  protected readonly optionalReferences = signal(false);
  protected readonly addReferences = computed(
    () =>
      !!this.preview()?.resolution.new_references.length &&
      (this.referencesRequired() || this.optionalReferences()),
  );
  protected readonly addSaga = signal(false);
  protected readonly sagaId = signal('');
  protected readonly identity = signal<IdentityReview | null>(null);
  protected readonly selection = signal<Partial<Record<ExternalFieldCode, EnrichmentMode>>>({});
  private readonly effectiveSelections = computed<EnrichmentSelection[]>(() =>
    (this.preview()?.enrichment?.fields ?? []).flatMap((field) => {
      const mode = this.selection()[field.field];
      if (
        !mode ||
        (mode === 'complement' &&
          Array.isArray(field.current) &&
          field.current.length === field.complement?.length)
      )
        return [];
      return [{ field: field.field, mode }];
    }),
  );
  protected readonly source = computed(() => {
    const preview = this.preview();
    return preview ? providerLabels[preview.reference.provider] : '';
  });
  protected readonly sagaName = computed(() => {
    const details = this.preview()?.offered.details;
    return details?.media_type === 'FILM' ? details.suggested_saga : null;
  });
  protected readonly search = computed(() => {
    const work = this.work();
    return work
      ? {
          id: work.id,
          title: work.input.title,
          type: work.input.details.media_type,
          provider: this.provider(),
        }
      : undefined;
  });
  protected readonly count = computed(
    () =>
      this.effectiveSelections().length +
      Number(this.useCover()) +
      Number(this.addReferences()) +
      Number(this.addSaga()),
  );
  protected readonly referencesRequired = computed(
    () =>
      !!this.preview()?.resolution.new_references.length &&
      (this.effectiveSelections().length > 0 || this.useCover()),
  );
  protected referenceLabel(reference: ExternalReference): string {
    const namespace = reference.namespace;
    const kind =
      namespace === 'edition'
        ? 'source.editionNamespace'
        : namespace === 'item'
          ? 'source.itemNamespace'
          : namespace === 'bnf_record'
            ? 'enrichment.recordNamespace'
            : ['show', 'tmdb_tv', 'metron_series'].includes(namespace)
              ? 'source.showNamespace'
              : 'source.workNamespace';
    return [providerLabels[reference.provider], this.i18n.t(kind), reference.external_id].join(
      ' · ',
    );
  }
  protected readonly canApply = computed(() => {
    const preview = this.preview();
    return (
      !!preview &&
      !this.saving() &&
      !this.expired() &&
      this.count() > 0 &&
      (!this.addSaga() || !preview.enrichment?.saga_candidates.length || !!this.sagaId())
    );
  });
  private readonly discardDialog = viewChild<ElementRef<HTMLDialogElement>>('discardDialog');
  private readonly dirty = signal(false);
  private autoSelectCover = true;
  private discard: { promise: Promise<boolean>; resolve: (discard: boolean) => void } | null = null;
  private generation = 0;
  private dead = false;
  private readonly context = computed(() => JSON.stringify(this.native.activeContext()));
  private readonly initialContext = this.context();
  private sources: ExternalSource[] = [];

  constructor() {
    effect(() => {
      if (this.context() !== this.initialContext) {
        this.generation++;
        this.loading.set(false);
        this.saving.set(false);
        this.expired.set(true);
        this.error.set(this.i18n.t('discovery.error.stale'));
      }
    });
  }

  ngOnInit(): void {
    void this.open();
  }

  ngOnDestroy(): void {
    this.dead = true;
    this.generation++;
    this.releaseCover();
    this.resolveDiscard(false);
  }

  private async open(): Promise<void> {
    const generation = ++this.generation;
    this.loading.set(true);
    try {
      const work = await this.catalog.get(this.mediaId);
      if (!this.isCurrent(generation)) return;
      this.work.set(work);
      const type = work.input.details.media_type;
      const [capabilities, sources] = await Promise.all([
        this.native.listProviderCapabilities(),
        this.native.listExternalSources(work.id),
      ]);
      if (!this.isCurrent(generation)) return;
      const capability = capabilities.find((entry) => entry.media_type === type);
      this.sources = sources;
      const provider = capability?.default_provider;
      if (provider && capability.available_providers.includes(provider)) {
        await this.chooseProvider(provider);
      }
    } catch (error) {
      if (this.isCurrent(generation)) this.showError(error);
    } finally {
      if (this.isCurrent(generation)) this.loading.set(false);
    }
  }

  private isCurrent(generation: number): boolean {
    return !this.dead && this.generation === generation && this.context() === this.initialContext;
  }

  protected async chooseProvider(provider: ExternalProvider): Promise<void> {
    this.provider.set(provider);
    this.error.set('');
    const known = this.sources.filter(({ reference }) => reference.provider === provider);
    const matches = known.filter(({ reference }) => reference.namespace !== 'edition');
    const editions = known.filter(({ reference }) => reference.namespace === 'edition');
    if (matches.length === 1 && editions.length <= 1) {
      await this.prepare(matches[0].reference, editions[0]?.reference.external_id ?? null);
    }
  }

  private async prepare(reference: ExternalReference, edition_id: string | null): Promise<void> {
    const type = this.work()?.input.details.media_type;
    if (!type) return;
    const generation = ++this.generation;
    this.loading.set(true);
    this.error.set('');
    try {
      const destination = { kind: 'enrichment', media_id: this.mediaId } as const;
      const preview = await this.native.previewExternal({
        media_type: type,
        reference,
        edition_id,
        destination,
        interface_language: this.i18n.language(),
      });
      if (this.isCurrent(generation)) this.acceptPreview({ preview, destination });
    } catch (error) {
      if (this.isCurrent(generation)) this.showError(error);
    } finally {
      if (this.isCurrent(generation)) this.loading.set(false);
    }
  }

  protected acceptPreview({ preview }: ExternalReview): void {
    if (this.context() !== this.initialContext || !preview.enrichment) return;
    const generation = ++this.generation;
    this.loading.set(false);
    this.releaseCover();
    this.provider.set(preview.reference.provider);
    this.preview.set(preview);
    this.error.set('');
    this.expired.set(false);
    this.coverError.set(false);
    this.autoSelectCover = true;
    this.dirty.set(false);
    this.identity.set(null);
    this.optionalReferences.set(false);
    this.addSaga.set(false);
    this.sagaId.set(
      preview.enrichment.saga_candidates.length === 1
        ? preview.enrichment.saga_candidates[0].id
        : '',
    );
    this.setFields(preview.enrichment.fields.filter(defaults));
    const type = this.work()?.input.details.media_type;
    if (type && offersProviderCover(preview.reference.provider, type)) {
      void this.prepareCover(preview, type, generation);
    }
  }

  private binding(preview: ExternalPreview, media_type: MediaType): RebindExternalPreviewRequest {
    const { reference, edition_id, revision, preview_token } = preview;
    return {
      reference,
      edition_id,
      revision,
      preview_token,
      media_type,
      destination: { kind: 'enrichment', media_id: this.mediaId },
    };
  }

  private async prepareCover(
    preview: ExternalPreview,
    type: MediaType,
    generation: number,
  ): Promise<void> {
    let token: string | null = null;
    try {
      const prepared = await this.covers.prepareExternal(this.binding(preview, type));
      if (!prepared) return;
      token = prepared.token;
      const url = await this.covers.preview(token);
      if (!this.isCurrent(generation) || this.saving()) {
        URL.revokeObjectURL(url);
        return;
      }
      const provenance = prepared.provenance;
      this.cover.set({
        url,
        token,
        credit: (provenance && coverCredit(provenance.credit, provenance.rights_policy)) || null,
      });
      token = null;
      if (this.autoSelectCover) this.useCover.set(!preview.enrichment?.shared_cover);
    } catch {
      if (this.isCurrent(generation)) this.coverError.set(true);
    } finally {
      if (token) this.covers.discard(token);
    }
  }

  private releaseCover(): void {
    const cover = this.cover();
    if (cover) {
      this.covers.discard(cover.token);
      URL.revokeObjectURL(cover.url);
    }
    this.cover.set(null);
    this.useCover.set(false);
  }

  protected async changeSource(): Promise<void> {
    if (!(await this.canLeave())) return;
    this.generation++;
    this.releaseCover();
    this.preview.set(null);
    this.error.set('');
    this.expired.set(false);
    this.dirty.set(false);
  }

  protected refresh(): void {
    const preview = this.preview();
    if (preview && !this.saving()) void this.prepare(preview.reference, preview.edition_id);
  }

  private setFields(fields: EnrichmentField[]): void {
    this.selection.set(
      Object.fromEntries(
        fields.map((field) => [field.field, field.complement ? 'complement' : 'replace']),
      ),
    );
  }

  protected selectFields(mode: 'missing' | 'all' | 'none'): void {
    const fields = this.preview()?.enrichment?.fields ?? [];
    this.setFields(mode === 'none' ? [] : fields.filter(mode === 'all' ? selectable : defaults));
    if (mode === 'none') {
      this.autoSelectCover = false;
      this.useCover.set(false);
      this.addSaga.set(false);
      this.optionalReferences.set(false);
    }
    this.changed();
  }

  protected toggleField(field: EnrichmentField, included: boolean): void {
    const next = { ...this.selection() };
    if (included) next[field.field] = field.complement ? 'complement' : 'replace';
    else delete next[field.field];
    this.selection.set(next);
    this.changed();
  }

  protected listMode(field: ExternalFieldCode, mode: string): void {
    if (mode !== 'replace' && mode !== 'complement') return;
    this.selection.update((selections) => ({ ...selections, [field]: mode }));
    this.changed();
  }

  protected changed(): void {
    this.dirty.set(true);
    this.identity.set(null);
  }

  protected differenceLabel(field: EnrichmentField): string {
    return this.i18n.t(`enrichment.${field.difference}`);
  }

  protected value(field: ExternalFieldCode, value: EnrichmentField['current']): string {
    if (value === null) return '—';
    if (Array.isArray(value)) {
      const values = field === 'genres' ? value.map((name) => mediaLabel(name, this.i18n)) : value;
      return new Intl.ListFormat(this.i18n.language()).format(values);
    }
    if (typeof value === 'object') return formatCalendarDate(value, this.i18n.language());
    if (typeof value === 'number') {
      const amount = formatNumber(value, this.i18n.language());
      return field === 'duration' ? `${amount} min` : amount;
    }
    const type = this.work()?.input.details.media_type;
    if (field === 'release_state' && type)
      return publicationLabel(this.i18n, value as ReleaseState, type);
    if (field === 'format' && value === 'SERIES')
      return this.i18n.t('catalog.serialPublicationFormat');
    return field === 'format' || field === 'demographic' || field === 'source_material'
      ? mediaLabel(value, this.i18n)
      : value;
  }

  protected async apply(review: string | null = null): Promise<void> {
    const preview = this.preview();
    const type = this.work()?.input.details.media_type;
    if (!preview || !type || !this.canApply()) return;
    const generation = this.generation;
    const selections = this.effectiveSelections();
    this.saving.set(true);
    this.error.set('');
    try {
      const result = await this.native.confirmEnrichment({
        binding: this.binding(preview, type),
        selections,
        add_references: this.addReferences(),
        saga: this.addSaga() ? (this.sagaId() ? 'associate' : 'create') : null,
        saga_id: this.addSaga() ? this.sagaId() || null : null,
        cover_token: this.useCover() ? (this.cover()?.token ?? null) : null,
        identity_review: review,
      });
      if (!this.isCurrent(generation)) return;
      if (result.kind === 'review_identity') {
        this.identity.set(result.review);
        return;
      }
      this.dirty.set(false);
      this.saving.set(false);
      await this.router.navigate(this.returnPath, {
        relativeTo: this.route,
        queryParamsHandling: 'preserve',
        state: this.returnState,
      });
    } catch (error) {
      if (!this.isCurrent(generation)) return;
      this.identity.set(null);
      const code = ipcErrorCode(error);
      if (code === 'external_preview_unavailable' || code === 'stale_context')
        this.expired.set(true);
      if (code === 'cover_token_unavailable') {
        this.releaseCover();
        this.coverError.set(true);
      } else {
        this.showError(error);
      }
    } finally {
      if (this.isCurrent(generation)) this.saving.set(false);
    }
  }

  private showError(error: unknown): void {
    this.error.set(
      discoveryError(this.i18n, error, this.source() || undefined) ||
        this.i18n.t('enrichment.error'),
    );
  }

  canLeave(): boolean | Promise<boolean> {
    if (this.saving()) return false;
    if (!this.dirty()) return true;
    if (this.discard) return this.discard.promise;
    const dialog = this.discardDialog()?.nativeElement;
    if (!dialog) return false;
    let resolve!: (decision: boolean) => void;
    const promise = new Promise<boolean>((complete) => (resolve = complete));
    this.discard = { promise, resolve };
    dialog.showModal();
    return promise;
  }

  protected resolveDiscard(discard: boolean): void {
    const pending = this.discard;
    this.discard = null;
    this.discardDialog()?.nativeElement.close();
    pending?.resolve(discard);
  }

  protected beforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty() || this.saving()) event.preventDefault();
  }
}
