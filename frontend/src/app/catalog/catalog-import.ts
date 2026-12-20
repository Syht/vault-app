import { Component, computed, inject, signal } from '@angular/core';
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
  ExternalFieldCode,
  ReleaseState,
} from '../native/generated/contracts';
import { CatalogClient } from './catalog-client';
import { CsvTemplates } from './csv-templates';
import { externalFieldLabel, externalReferenceLabel } from './external-display';
import { mediaLabel, publicationLabel } from './media-display';

type RowChoice = {
  action: string;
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
  protected readonly i18n = inject(I18n);
  private readonly client = inject(CatalogClient);
  protected readonly preview = signal<CsvImportPreview | null>(null);
  private readonly choices = signal(new Map<number, RowChoice>());
  protected readonly busy = signal(false);
  protected readonly confirming = signal(false);
  protected readonly saved = signal<{
    count: number;
    create: number;
    enrich: number;
    excluded: number;
  } | null>(null);
  protected readonly error = signal<
    | 'catalog.csvReadError'
    | 'catalog.csvLimit'
    | 'catalog.csvReviewLimit'
    | 'catalog.csvStale'
    | 'catalog.csvWriteError'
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
      if (row.error || choice.sources !== 'keep' || ['ignore', 'pending'].includes(choice.action)) {
        continue;
      }
      for (const source of row.sources) {
        const key = this.referenceKey(source);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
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

  protected async chooseFile(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const preview = await this.client.prepareCsv();
      if (!preview) return;
      this.choices.set(new Map(preview.rows.map((row) => [row.line, this.defaults(row)])));
      this.selectFilter('all');
      this.confirming.set(false);
      this.saved.set(null);
      this.preview.set(preview);
    } catch (error) {
      const field = typeof error === 'object' && error && 'field' in error ? error.field : null;
      this.error.set(
        field === 'csv_limit'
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
    return row.candidates.length > 0 || row.batch_duplicate || row.source_issue !== null;
  }

  private defaults(row: CsvReviewRow): RowChoice {
    return {
      action: row.error || this.needsChoice(row) ? 'pending' : 'create',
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
      choices.set(row.line, { ...this.choice(row), action: 'ignore', acknowledge: true });
    }
    this.choices.set(choices);
    this.page.set(0);
  }

  protected toggleInvalidExclusion(row: CsvReviewRow): void {
    this.update(row, { action: this.choice(row).action === 'ignore' ? 'pending' : 'ignore' });
  }

  protected selectAction(row: CsvReviewRow, action: string): void {
    const candidate = row.candidates.find(({ id }) => id === action);
    const fields: Record<string, EnrichmentMode> = {};
    for (const field of candidate?.fields ?? []) {
      if (field.difference === 'missing' || field.difference === 'more_precise') {
        fields[field.field] = field.complement ? 'complement' : 'replace';
      }
    }
    this.update(row, { action, fields, acknowledge: action === 'ignore' });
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

  protected label(field: string): string {
    if (field === 'description') return this.i18n.t('catalog.description');
    if (field === 'creators') return this.i18n.t('catalog.creator');
    if (field === 'episode_duration') return this.i18n.t('catalog.episodeDuration');
    return externalFieldLabel(field as ExternalFieldCode, this.i18n);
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
      this.saved.set({ count, create, enrich, excluded });
    } catch (error) {
      this.error.set(
        ipcErrorCode(error) === 'review_expired' ? 'catalog.csvStale' : 'catalog.csvWriteError',
      );
    } finally {
      this.preview.set(null);
      this.choices.set(new Map());
      this.confirming.set(false);
      this.busy.set(false);
    }
  }
}
