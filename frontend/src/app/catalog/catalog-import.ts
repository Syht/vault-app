import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatCalendarDate, formatNumber } from '../i18n/formats';
import { I18n } from '../i18n/i18n';
import { ipcErrorCode } from '../i18n/ipc-error';
import type {
  CsvCandidate,
  CsvDecision,
  CsvField,
  CsvImportPreview,
  CsvIdentityMatch,
  CsvReviewRow,
  CsvSagaDecision,
  EnrichmentMode,
  ReleaseState,
} from '../native/generated/contracts';
import type { StaticMessageKey } from '../i18n/messages';
import { CatalogClient } from './catalog-client';
import { CsvTemplates } from './csv-templates';
import { externalFieldLabels, externalReferenceLabel } from './external-display';
import { mediaLabel, publicationLabel } from './media-display';

const csvFieldLabels: Readonly<Record<string, StaticMessageKey>> = {
  ...externalFieldLabels,
  media_type: 'catalog.type',
  sagas: 'saga.title',
  authors: 'catalog.author',
  directors: 'catalog.director',
  studios: 'catalog.studio',
  illustrators: 'catalog.illustrator',
  writers: 'catalog.scenarist',
  colorists: 'catalog.colorist',
  description: 'catalog.description',
  creators: 'catalog.creator',
  episode_duration: 'catalog.episodeDuration',
};

type RowChoice = {
  action: string;
  priorAction?: string;
  fields: Record<string, EnrichmentMode>;
  sources: 'keep' | 'omit' | 'unresolved';
  acknowledge: boolean;
  sagas: CsvSagaDecision[];
  omittedSagas: number[];
};
type Filter = 'all' | 'ready' | 'invalid' | 'review' | 'excluded';

@Component({
  imports: [RouterLink, CsvTemplates],
  templateUrl: './catalog-import.html',
  styleUrl: './catalog-import.scss',
})
export class CatalogImport {
  private readonly injector = inject(Injector);
  private readonly recovery = viewChild<ElementRef<HTMLButtonElement>>('recovery');
  protected readonly i18n = inject(I18n);
  private readonly client = inject(CatalogClient);
  protected readonly preview = signal<CsvImportPreview | null>(null);
  private readonly choices = signal(new Map<number, RowChoice>());
  protected readonly busy = signal(false);
  protected readonly windowsDrop = /Windows/i.test(navigator.userAgent);
  protected readonly dropActive = signal(false);
  protected readonly confirming = signal(false);
  protected readonly saved = signal<{
    count: number;
    create: number;
    enrich: number;
    excluded: number;
  } | null>(null);
  protected readonly error = signal<
    | 'catalog.csvReadError'
    | 'catalog.vaultIsBusyPleaseTryAgain'
    | 'catalog.csvLimit'
    | 'catalog.csvReviewLimit'
    | 'catalog.csvStale'
    | 'catalog.csvWriteError'
    | 'catalog.csvPreviewBusy'
    | 'catalog.csvUnconfirmed'
    | 'catalog.csvDropInvalid'
    | null
  >(null);
  protected readonly filter = signal<Filter>('all');
  protected readonly page = signal(0);
  protected readonly pageSize = 25;
  protected readonly nextPage = (page: number) => page + 1;
  protected readonly previousPage = (page: number) => page - 1;
  protected readonly filters = ['all', 'ready', 'invalid', 'review', 'excluded'] as const;
  protected readonly referenceLabel = externalReferenceLabel;
  protected readonly mediaLabel = mediaLabel;

  private readonly rows = computed(() => this.preview()?.rows ?? []);
  private readonly targetCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const { action } of this.choices().values()) {
      if (action !== 'create' && action !== 'ignore' && action !== 'pending') {
        counts.set(action, (counts.get(action) ?? 0) + 1);
      }
    }
    return counts;
  });
  private readonly referenceCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const row of this.rows()) {
      const choice = this.choice(row);
      if (row.error || choice.sources !== 'keep' || choice.action === 'ignore') {
        continue;
      }
      for (const key of new Set(row.sources.map((source) => this.referenceKey(source)))) {
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    return counts;
  });
  private readonly titleCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const row of this.rows()) {
      if (row.error || this.choice(row).action === 'ignore') continue;
      for (const key of row.batch_title_keys) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  });
  protected readonly groups = computed(() => {
    const groups: Record<Exclude<Filter, 'all'>, CsvReviewRow[]> = {
      ready: [],
      invalid: [],
      review: [],
      excluded: [],
    };
    for (const row of this.rows()) groups[this.status(row)].push(row);
    return { ...groups, all: this.rows() };
  });
  protected readonly remaining = computed(() => this.groups()[this.filter()].length);
  protected readonly visible = computed(() =>
    this.groups()[this.filter()].slice(
      this.page() * this.pageSize,
      (this.page() + 1) * this.pageSize,
    ),
  );
  protected readonly readyCount = computed(() => this.groups().ready.length);
  protected readonly step = computed(() =>
    this.confirming() || this.saved() !== null ? 3 : this.preview() ? 2 : 1,
  );
  protected readonly steps = [
    'catalog.csvStepFile',
    'catalog.csvStepReview',
    'catalog.csvStepConfirm',
  ] as const;
  protected readonly totals = computed(() => {
    const groups = this.groups();
    const create = groups.ready.filter((row) => this.choice(row).action === 'create').length;
    return {
      create,
      enrich: groups.ready.length - create,
      review: groups.review.length,
      invalid: groups.invalid.length,
      excluded: groups.excluded.length,
    };
  });
  protected readonly unresolved = computed(() => [
    ...this.groups().invalid,
    ...this.groups().review,
  ]);
  protected readonly canConfirm = computed(
    () => !this.busy() && this.readyCount() > 0 && this.unresolved().length === 0,
  );

  canLeave(): boolean {
    return !this.busy() && (!this.preview() || window.confirm(this.i18n.t('catalog.csvLeave')));
  }

  protected dragOver(event: DragEvent): void {
    if (!this.windowsDrop || !event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = this.busy() ? 'none' : 'copy';
    this.dropActive.set(!this.busy());
  }

  protected dragLeave(event: DragEvent): void {
    if (
      event.currentTarget instanceof HTMLElement &&
      event.relatedTarget instanceof Node &&
      event.currentTarget.contains(event.relatedTarget)
    )
      return;
    this.dropActive.set(false);
  }

  protected async dropFile(event: DragEvent): Promise<void> {
    if (!this.windowsDrop || !event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    this.dropActive.set(false);
    if (this.busy()) return;
    const { files } = event.dataTransfer;
    const file = files.item(0);
    if (files.length !== 1 || !file || !/\.csv$/i.test(file.name)) {
      this.error.set('catalog.csvDropInvalid');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      this.error.set('catalog.csvLimit');
      return;
    }
    await this.chooseFile(file);
  }

  protected async startAnotherImport(): Promise<void> {
    if (this.busy()) return;
    this.saved.set(null);
    this.error.set(null);
    this.selectFilter('all');
    if (!this.windowsDrop) await this.chooseFile();
  }

  protected async chooseFile(file?: File): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const preview = await (file ? this.client.prepareDroppedCsv(file) : this.client.prepareCsv());
      if (!preview) return;
      this.choices.set(new Map(preview.rows.map((row) => [row.line, this.defaults(row)])));
      this.selectFilter('all');
      this.confirming.set(false);
      this.saved.set(null);
      this.preview.set(preview);
    } catch (error) {
      const field = typeof error === 'object' && error && 'field' in error ? error.field : null;
      this.error.set(
        ipcErrorCode(error) === 'busy'
          ? 'catalog.vaultIsBusyPleaseTryAgain'
          : field === 'csv_limit'
            ? 'catalog.csvLimit'
            : field === 'csv_review_limit'
              ? 'catalog.csvReviewLimit'
              : 'catalog.csvReadError',
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected choice(row: CsvReviewRow): RowChoice {
    return this.choices().get(row.line) ?? this.defaults(row);
  }

  protected status(row: CsvReviewRow): Exclude<Filter, 'all'> {
    const choice = this.choice(row);
    if (choice.action === 'ignore') return 'excluded';
    if (row.error) return 'invalid';
    if (choice.action === 'pending') return 'review';
    if (
      choice.sources === 'unresolved' ||
      (choice.sources === 'keep' && row.reference_owner && row.reference_owner !== choice.action) ||
      (choice.action === 'create' && this.needsChoice(row) && !choice.acknowledge) ||
      (this.identityNeedsConfirmation(row) && !choice.acknowledge) ||
      row.sagas.some((_, index) => this.sagaValue(row, index) === 'pending') ||
      this.batchConflict(row)
    )
      return 'review';
    return 'ready';
  }

  protected needsChoice(row: CsvReviewRow): boolean {
    return this.needsCatalogChoice(row) || this.hasTitleConflict(row);
  }

  private needsCatalogChoice(row: CsvReviewRow): boolean {
    return row.candidates.length > 0 || row.source_issue !== null;
  }

  protected hasTitleConflict(row: CsvReviewRow): boolean {
    return (
      this.choice(row).action !== 'ignore' &&
      row.batch_title_keys.some((key) => (this.titleCounts().get(key) ?? 0) > 1)
    );
  }

  private defaults(row: CsvReviewRow): RowChoice {
    return {
      action: row.error || this.needsCatalogChoice(row) ? 'pending' : 'create',
      fields: {},
      sources: row.source_issue ? 'unresolved' : row.sources.length ? 'keep' : 'omit',
      acknowledge: false,
      sagas: row.sagas.flatMap(({ candidates }, index) =>
        candidates.length <= 1 ? [{ index, target: candidates[0]?.id ?? null }] : [],
      ),
      omittedSagas: [],
    };
  }

  protected selectFilter(value: Filter): void {
    this.filter.set(value);
    this.page.set(0);
  }

  protected filterText(option: Filter): string {
    return this.i18n.t(`catalog.csv_${option}`, { count: this.groups()[option].length });
  }

  protected statusText(row: CsvReviewRow): string {
    const status = this.status(row);
    if (status === 'ready') {
      return this.i18n.t(
        this.choice(row).action === 'create' ? 'catalog.csvToCreate' : 'catalog.csvToEnrich',
      );
    }
    return this.i18n.t(`catalog.csvStatus_${status}`);
  }

  protected lineText(line: number): string {
    return this.i18n.t('catalog.csvLine', { line: formatNumber(line, this.i18n.language()) });
  }

  protected differenceText(field: CsvField): string {
    return this.i18n.t(`enrichment.${field.difference}`);
  }

  protected excludeUnresolved(): void {
    const choices = new Map(this.choices());
    for (const row of this.unresolved()) {
      const choice = this.choice(row);
      choices.set(row.line, { ...choice, action: 'ignore', priorAction: choice.action });
    }
    this.choices.set(choices);
    this.page.set(0);
  }

  protected toggleInvalidExclusion(row: CsvReviewRow): void {
    this.update(row, { action: this.choice(row).action === 'ignore' ? 'pending' : 'ignore' });
  }

  protected selectAction(row: CsvReviewRow, action: string): void {
    const previous = this.choice(row);
    if (action === 'ignore') {
      this.update(row, { action, priorAction: previous.action });
      return;
    }
    if (action === previous.priorAction) {
      this.update(row, { action, priorAction: undefined });
      return;
    }
    const candidate = row.candidates.find(({ id }) => id === action);
    const fields: Record<string, EnrichmentMode> = {};
    for (const field of candidate?.fields ?? []) {
      if (field.difference === 'missing' || field.difference === 'more_precise') {
        fields[field.field] = field.complement ? 'complement' : 'replace';
      }
    }
    this.update(row, { action, fields, acknowledge: false, priorAction: undefined });
  }

  protected candidate(row: CsvReviewRow): CsvCandidate | undefined {
    return row.candidates.find(({ id }) => id === this.choice(row).action);
  }

  protected identityNeedsConfirmation(row: CsvReviewRow): boolean {
    const choice = this.choice(row);
    return (
      !!this.candidate(row)?.identity_matches.length &&
      !!(choice.fields['title'] || choice.fields['original_title'] || choice.fields['release_date'])
    );
  }

  protected identityLabel(item: CsvIdentityMatch): string {
    const date = item.release_date
      ? formatCalendarDate(item.release_date, this.i18n.language())
      : '';
    return [item.title, date, item.id.slice(-6)].filter(Boolean).join(' · ');
  }

  protected targetLabel(row: CsvReviewRow, item: CsvCandidate): string {
    if (row.candidates.length > 1) return this.identityLabel(item);
    if (!item.release_date) return item.title;
    return `${item.title} · ${formatCalendarDate(item.release_date, this.i18n.language())}`;
  }

  private referenceKey(source: CsvReviewRow['sources'][number]): string {
    const { provider, namespace, external_id } = source.reference;
    return JSON.stringify([provider, namespace, external_id]);
  }

  protected batchConflict(row: CsvReviewRow): boolean {
    const choice = this.choice(row);
    return (
      (this.targetCounts().get(choice.action) ?? 0) > 1 ||
      (choice.sources === 'keep' &&
        row.sources.some(
          (source) => (this.referenceCounts().get(this.referenceKey(source)) ?? 0) > 1,
        ))
    );
  }

  protected setAcknowledge(row: CsvReviewRow, acknowledge: boolean): void {
    this.update(row, { acknowledge });
  }

  protected selectSources(row: CsvReviewRow, value: string): void {
    if (value === 'keep' || value === 'omit' || value === 'unresolved') {
      this.update(row, { sources: value });
    }
  }

  protected sourceCanKeep(row: CsvReviewRow): boolean {
    return (
      !row.source_issue && (!row.reference_owner || row.reference_owner === this.choice(row).action)
    );
  }

  protected setField(row: CsvReviewRow, field: CsvField, checked: boolean): void {
    const fields = { ...this.choice(row).fields };
    if (checked) fields[field.field] = field.complement ? 'complement' : 'replace';
    else delete fields[field.field];
    this.update(row, { fields });
  }

  protected setMode(row: CsvReviewRow, field: string, mode: string): void {
    if (mode === 'complement' || mode === 'replace') {
      this.update(row, { fields: { ...this.choice(row).fields, [field]: mode } });
    }
  }

  protected sagaValue(row: CsvReviewRow, index: number): string {
    const choice = this.choice(row);
    const item = choice.sagas.find((saga) => saga.index === index);
    if (item) return item.target ?? 'create';
    return choice.omittedSagas.includes(index) ? 'ignore' : 'pending';
  }

  protected selectSaga(row: CsvReviewRow, index: number, value: string): void {
    const sagas = this.choice(row).sagas.filter((saga) => saga.index !== index);
    const omittedSagas = this.choice(row).omittedSagas.filter((omitted) => omitted !== index);
    if (value !== 'ignore') sagas.push({ index, target: value === 'create' ? null : value });
    else omittedSagas.push(index);
    this.update(row, { sagas, omittedSagas });
  }

  protected rowError(field: string): string {
    if (!Object.hasOwn(csvFieldLabels, field)) {
      return this.i18n.t('catalog.csvInvalidRow');
    }
    return this.i18n.t('catalog.csvRowError', { field: this.label(field) });
  }

  protected label(field: string): string {
    return this.i18n.t(csvFieldLabels[field]);
  }

  protected value(row: CsvReviewRow, field: string, value: CsvField['current']): string {
    if (value === null) return '—';
    if (Array.isArray(value)) {
      const values = field === 'genres' ? value.map((name) => mediaLabel(name, this.i18n)) : value;
      return new Intl.ListFormat(this.i18n.language()).format(values);
    }
    if (typeof value === 'object') {
      if ('kind' in value) {
        if (value.kind === 'variable') return this.i18n.t('catalog.csvVariable');
        return `${formatNumber(value.minutes, this.i18n.language())} min`;
      }
      return formatCalendarDate(value, this.i18n.language());
    }
    if (typeof value === 'number') return formatNumber(value, this.i18n.language());
    if (field === 'release_state' && row.input) {
      return publicationLabel(this.i18n, value as ReleaseState, row.input.details.media_type);
    }
    if (field === 'format' && value === 'SERIES')
      return this.i18n.t('catalog.serialPublicationFormat');
    return field === 'format' || field === 'demographic' || field === 'source_material'
      ? mediaLabel(value, this.i18n)
      : value;
  }

  private update(row: CsvReviewRow, patch: Partial<RowChoice>): void {
    this.choices.update((choices) =>
      new Map(choices).set(row.line, { ...this.choice(row), ...patch }),
    );
    this.page.update((page) =>
      Math.min(page, Math.max(0, Math.ceil(this.remaining() / this.pageSize) - 1)),
    );
  }

  protected async apply(): Promise<void> {
    const preview = this.preview();
    if (!preview || !this.confirming() || !this.canConfirm()) return;
    this.busy.set(true);
    this.error.set(null);
    const decisions = this.groups().ready.map((row): CsvDecision => {
      const choice = this.choice(row);
      return {
        line: row.line,
        action:
          choice.action === 'create'
            ? { kind: 'create' }
            : {
                kind: 'enrich',
                target: choice.action,
                fields: Object.entries(choice.fields).map(([field, mode]) => ({ field, mode })),
              },
        keep_sources: choice.sources === 'keep',
        confirm_identity: choice.acknowledge,
        sagas: choice.sagas,
        omitted_sagas: choice.omittedSagas,
      };
    });
    try {
      const { create, enrich, excluded } = this.totals();
      const count = await this.client.applyCsv(preview.token, decisions);
      if (count === decisions.length) this.saved.set({ count, create, enrich, excluded });
      else this.error.set('catalog.csvUnconfirmed');
    } catch (error) {
      const code = ipcErrorCode(error);
      if (code === 'csv_preview_busy') {
        this.error.set('catalog.csvPreviewBusy');
        return;
      }
      // A lost reply can follow a commit. Only a fresh native review can authorize another write.
      if (code === 'review_expired') this.error.set('catalog.csvStale');
      else if (code === 'busy' || code === 'invalid_field' || code === 'review_required')
        this.error.set('catalog.csvWriteError');
      else this.error.set('catalog.csvUnconfirmed');
    } finally {
      this.busy.set(false);
      if (this.error()) {
        afterNextRender(
          () => {
            if (this.error() && document.activeElement === document.body)
              this.recovery()?.nativeElement.focus();
          },
          { injector: this.injector },
        );
      }
    }
    this.preview.set(null);
    this.choices.set(new Map());
    this.confirming.set(false);
  }
}
