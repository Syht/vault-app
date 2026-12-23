import {
  afterNextRender,
  Injector,
  viewChild,
  ElementRef,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NativeClient } from '../native/native-client';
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
  private readonly activeContext = inject(NativeClient).activeContext;
  private readonly profile = computed(() => JSON.stringify(this.activeContext()));
  private readonly injector = inject(Injector);
  private readonly addButton = viewChild<ElementRef<HTMLButtonElement>>('addButton');
  private readonly retryButton = viewChild<ElementRef<HTMLButtonElement>>('retryButton');
  private readonly savedLink = viewChild<ElementRef<HTMLAnchorElement>>('savedLink');
  private readonly picker = viewChild(WorkPicker);
  private readonly creation = viewChild<ElementRef<HTMLDialogElement>>('creation');
  private readonly deletion = viewChild<ElementRef<HTMLDialogElement>>('deletion');
  protected readonly recovery = signal<string[] | null>(null);
  protected readonly needsRefresh = signal(false);
  private loadRequest = 0;

  constructor() {
    effect(() => {
      const id = this.sagaId();
      this.profile();
      untracked(() => {
        this.picker()?.reset();
        this.creation()?.nativeElement.close();
        this.deletion()?.nativeElement.close();
        this.recovery.set(null);
        this.needsRefresh.set(false);
        this.editor.set(null);
        this.detail.set(null);
        void this.load(id);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.loadRequest++;
    });
  }

  protected async load(id: string | null, confirmed = false): Promise<void> {
    const request = ++this.loadRequest;
    this.busy.set(true);
    this.failed.set(false);
    try {
      const [sagas, detail] = await Promise.all([
        this.client.listSagas(),
        id ? this.client.readSaga(id) : null,
      ]);
      if (request === this.loadRequest) {
        if (this.needsRefresh()) {
          afterNextRender(
            () => {
              if (request === this.loadRequest) this.addButton()?.nativeElement.focus();
            },
            { injector: this.injector },
          );
        }
        this.needsRefresh.set(false);
        this.sagas.set(sagas);
        this.detail.set(detail);
      }
    } catch {
      if (request === this.loadRequest) {
        this.failed.set(true);
        if (confirmed) {
          this.needsRefresh.set(true);
          afterNextRender(
            () => {
              if (request === this.loadRequest) this.retryButton()?.nativeElement.focus();
            },
            { injector: this.injector },
          );
          this.detail.set(null);
        }
      }
    } finally {
      if (request === this.loadRequest) this.busy.set(false);
    }
  }

  protected cancel(dialog: HTMLDialogElement, event?: Event): void {
    event?.preventDefault();
    if (this.busy()) return;
    dialog.close();
    if (this.editor() === 'create') this.editor.set(null);
    this.failed.set(false);
  }

  protected beginEdit(): void {
    if (this.busy() || this.needsRefresh() || this.recovery()) return;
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
    if (this.busy()) return;
    const works = [...this.works()];
    const target = index + step;
    if (target < 0 || target >= works.length) return;
    [works[index], works[target]] = [works[target], works[index]];
    this.works.set(works);
  }

  protected remove(work: Media): void {
    if (this.busy()) return;
    this.works.update((works) => works.filter(({ id }) => id !== work.id));
  }

  protected async save(): Promise<void> {
    const name = this.submittedName();
    if (!name || !this.editor() || this.busy() || this.needsRefresh()) return;
    const saga_id = this.sagaId();
    const work_ids = this.works().map(({ id }) => id);
    const request: ChangeSagaRequest = saga_id
      ? { action: 'edit', saga_id, name, work_ids }
      : { action: 'create', name, work_ids };
    const id = await this.change(request);
    if (!id) return;
    this.editor.set(null);
    if (saga_id) await this.load(saga_id, true);
    else {
      this.creation()?.nativeElement.close();
      await this.openSaved(['/catalog/sagas', id]);
    }
  }

  protected async delete(dialog: HTMLDialogElement): Promise<void> {
    const saga_id = this.sagaId();
    if (saga_id && (await this.change({ action: 'delete', saga_id }))) {
      dialog.close();
      this.editor.set(null);
      this.detail.set(null);
      await this.openSaved(['/catalog/sagas']);
    }
  }

  private async openSaved(destination: string[]): Promise<void> {
    this.recovery.set(destination);
    // Keep only a navigation link if the router refuses the transition.
    const generation = this.loadRequest;
    const opened = await this.router.navigate(destination).catch(() => false);
    if (!opened && generation === this.loadRequest) {
      afterNextRender(() => this.savedLink()?.nativeElement.focus(), { injector: this.injector });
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
    await this.load(saga_id, true);
    return true;
  };

  private async change(request: ChangeSagaRequest): Promise<string | null> {
    if (this.busy() || this.needsRefresh() || this.recovery()) return null;
    const generation = this.loadRequest;
    const profile = this.profile();
    const id = this.sagaId();
    const current = () =>
      generation === this.loadRequest && id === this.sagaId() && profile === this.profile();
    this.busy.set(true);
    this.failed.set(false);
    try {
      const result = await this.client.changeSaga(request);
      return current() ? result : null;
    } catch {
      if (current() && request.action !== 'append') {
        this.failed.set(true);
        const dialog = request.action === 'delete' ? this.deletion() : this.creation();
        if (dialog?.nativeElement.open)
          afterNextRender(
            () => {
              if (current() && dialog.nativeElement.open)
                dialog.nativeElement.querySelector<HTMLElement>('input,button.secondary')?.focus();
            },
            { injector: this.injector },
          );
      }
      return null;
    } finally {
      if (current()) this.busy.set(false);
    }
  }
}
