import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { I18n } from '../i18n/i18n';
import { formatNumber } from '../i18n/formats';
import type {
  ChangeSagaRequest,
  Media,
  SagaDetail,
  SagaSummary,
} from '../native/generated/contracts';
import { CatalogClient } from './catalog-client';
import { mediaLabel } from './media-display';
import { MediaPortrait } from './media-portrait';

function normalizedName(name: string): string {
  return name.trim().replace(/\s+/gu, ' ').toLowerCase().normalize('NFC');
}

@Component({
  imports: [RouterLink, MediaPortrait, NgTemplateOutlet],
  templateUrl: './sagas.html',
  styleUrl: './sagas.scss',
})
export class Sagas {
  private readonly client = inject(CatalogClient);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly i18n = inject(I18n);
  private readonly routeParams = toSignal(this.route.paramMap, { requireSync: true });
  protected readonly sagaId = computed(() => this.routeParams().get('id'));
  protected readonly detail = signal<SagaDetail | null>(null);
  protected readonly sagas = signal<SagaSummary[]>([]);
  protected readonly search = signal('');
  protected readonly visibleSagas = computed(() =>
    this.sagas().filter((saga) =>
      normalizedName(saga.name).includes(normalizedName(this.search())),
    ),
  );
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly editor = signal<'create' | 'edit' | null>(null);
  protected readonly name = signal('');
  protected readonly duplicateNames = computed(() =>
    this.sagas().filter(
      (saga) =>
        saga.id !== this.sagaId() && normalizedName(saga.name) === normalizedName(this.name()),
    ),
  );
  protected readonly works = signal<Media[]>([]);
  protected readonly pickerItems = signal<Media[]>([]);
  protected readonly picked = signal(new Set<string>());
  protected readonly pickerBusy = signal(false);
  protected readonly pickerPage = signal(0);
  protected readonly pickerHasNext = signal(false);
  private pickerRequest = 0;
  private loadRequest = 0;
  private readonly pickerSize = 12;

  constructor() {
    effect(() => {
      const id = this.sagaId();
      untracked(() => {
        this.editor.set(null);
        this.detail.set(null);
        void this.load(id);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.loadRequest++;
      this.pickerRequest++;
    });
  }

  private async load(id: string | null): Promise<void> {
    const request = ++this.loadRequest;
    this.busy.set(true);
    this.failed.set(false);
    try {
      const [sagas, detail] = await Promise.all([
        this.client.listSagas(),
        id ? this.client.readSaga(id) : null,
      ]);
      if (request === this.loadRequest) {
        this.sagas.set(sagas);
        this.detail.set(detail);
      }
    } catch {
      if (request === this.loadRequest) this.failed.set(true);
    } finally {
      if (request === this.loadRequest) this.busy.set(false);
    }
  }

  protected beginEdit(): void {
    const detail = this.detail();
    this.failed.set(false);
    this.name.set(detail?.saga.name ?? '');
    this.works.set(detail?.works ?? []);
    this.editor.set(detail ? 'edit' : 'create');
  }

  protected label(work: Media): string {
    return mediaLabel(work.input.details.media_type, this.i18n);
  }

  protected pageLabel(): string {
    return this.i18n.t('saga.page', {
      page: formatNumber(this.pickerPage() + 1, this.i18n.language()),
    });
  }

  protected move(index: number, step: number): void {
    const works = [...this.works()];
    const target = index + step;
    if (target < 0 || target >= works.length) return;
    [works[index], works[target]] = [works[target], works[index]];
    this.works.set(works);
  }

  protected remove(work: Media): void {
    this.works.update((works) => works.filter(({ id }) => id !== work.id));
  }

  protected async save(): Promise<void> {
    const name = this.name().trim();
    if (!name || this.busy()) return;
    const saga_id = this.sagaId();
    const work_ids = this.works().map(({ id }) => id);
    const request: ChangeSagaRequest = saga_id
      ? { action: 'edit', saga_id, name, work_ids }
      : { action: 'create', name, work_ids };
    const id = await this.change(request);
    if (!id) return;
    this.editor.set(null);
    if (saga_id) await this.load(saga_id);
    else await this.router.navigate(['/catalog/sagas', id]);
  }

  protected async delete(dialog: HTMLDialogElement): Promise<void> {
    const saga_id = this.sagaId();
    if (saga_id && (await this.change({ action: 'delete', saga_id }))) {
      dialog.close();
      await this.router.navigate(['/catalog/sagas']);
    }
  }

  protected openPicker(dialog: HTMLDialogElement, search: HTMLInputElement): void {
    this.picked.set(new Set());
    search.value = '';
    dialog.showModal();
    void this.lookup('', 0);
  }

  protected async lookup(title: string, page: number): Promise<void> {
    const request = ++this.pickerRequest;
    this.pickerPage.set(page);
    this.pickerItems.set([]);
    this.pickerBusy.set(true);
    try {
      const result = await this.client.list({
        title,
        page,
        size: this.pickerSize,
        media_type: null,
        genre: null,
        release_state: null,
        missing_release_state: false,
        exclude_saga_id: this.sagaId() ?? undefined,
      });
      if (request !== this.pickerRequest) return;
      this.pickerItems.set(result.items);
      this.pickerHasNext.set((page + 1) * this.pickerSize < result.total);
    } catch {
      if (request === this.pickerRequest) this.failed.set(true);
    } finally {
      if (request === this.pickerRequest) this.pickerBusy.set(false);
    }
  }

  protected toggle(id: string, checked: boolean): void {
    const selected = new Set(this.picked());
    if (checked) selected.add(id);
    else selected.delete(id);
    this.picked.set(selected);
  }

  protected async append(dialog: HTMLDialogElement): Promise<void> {
    const saga_id = this.sagaId();
    const work_ids = [...this.picked()];
    if (!saga_id || !work_ids.length) return;
    if (await this.change({ action: 'append', saga_id, work_ids })) {
      dialog.close();
      await this.load(saga_id);
    }
  }

  private async change(request: ChangeSagaRequest): Promise<string | null> {
    if (this.busy()) return null;
    this.busy.set(true);
    this.failed.set(false);
    try {
      return await this.client.changeSaga(request);
    } catch {
      this.failed.set(true);
      return null;
    } finally {
      this.busy.set(false);
    }
  }
}
