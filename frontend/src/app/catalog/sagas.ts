import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { I18n } from '../i18n/i18n';
import { WorkPicker } from './work-picker';
import type {
  ChangeSagaRequest,
  Media,
  SagaDetail,
  SagaSummary,
} from '../native/generated/contracts';
import { CatalogClient } from './catalog-client';
import { mediaLabel } from './media-display';
import { MediaPortrait } from './media-portrait';
import { normalizedSagaName, trimSagaName } from './saga-name';

@Component({
  imports: [RouterLink, MediaPortrait, NgTemplateOutlet, WorkPicker],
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
      normalizedSagaName(saga.name).includes(normalizedSagaName(this.search())),
    ),
  );
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly editor = signal<'create' | 'edit' | null>(null);
  protected readonly name = signal('');
  protected readonly submittedName = computed(() => trimSagaName(this.name()));
  protected readonly duplicateNames = computed(() =>
    this.sagas().filter(
      (saga) =>
        saga.id !== this.sagaId() &&
        normalizedSagaName(saga.name) === normalizedSagaName(this.name()),
    ),
  );
  protected readonly works = signal<Media[]>([]);
  private loadRequest = 0;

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
    const name = this.submittedName();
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

  protected readonly findWorks = (title: string, page: number, size: number) =>
    this.client.list({
      title,
      page,
      size,
      media_type: null,
      genre: null,
      release_state: null,
      missing_release_state: false,
      exclude_saga_id: this.sagaId() ?? undefined,
    });

  protected readonly appendWorks = async (work_ids: string[]): Promise<boolean> => {
    const saga_id = this.sagaId();
    if (!saga_id || !(await this.change({ action: 'append', saga_id, work_ids }))) return false;
    await this.load(saga_id);
    return true;
  };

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
