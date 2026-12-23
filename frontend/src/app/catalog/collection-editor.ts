import {
  afterNextRender,
  DestroyRef,
  Injector,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { I18n } from '../i18n/i18n';
import type { CollectionChange, CollectionSummary } from '../native/generated/contracts';

export function collectionName(value: string): string {
  return value
    .replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '')
    .replace(/\p{White_Space}+/gu, ' ')
    .toLowerCase()
    .normalize('NFC');
}

export function validCollectionName(value: string): boolean {
  const name = value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '');
  return !!name && !name.includes('\0') && Array.from(name).length <= 255;
}

@Component({
  selector: 'app-collection-editor',
  templateUrl: './collection-editor.html',
  styleUrls: ['./sagas.scss', './collection-editor.scss'],
})
export class CollectionEditor {
  readonly collections = input.required<CollectionSummary[]>();
  readonly apply = input.required<(change: CollectionChange) => Promise<boolean>>();
  protected readonly i18n = inject(I18n);
  protected readonly item = signal<CollectionSummary | null>(null);
  protected readonly name = signal('');
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly deleting = signal(false);
  protected readonly duplicate = computed(() =>
    this.collections().some(
      ({ id, name }) =>
        id !== this.item()?.id && collectionName(name) === collectionName(this.name()),
    ),
  );
  protected readonly valid = computed(() => validCollectionName(this.name()) && !this.duplicate());
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  private readonly injector = inject(Injector);
  private readonly lifetime = inject(DestroyRef);
  private readonly cancelDelete = viewChild<ElementRef<HTMLButtonElement>>('cancelDelete');
  private readonly trash = viewChild<ElementRef<HTMLButtonElement>>('trash');
  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('input');

  protected confirmDelete(show: boolean): void {
    if (this.busy()) return;
    this.failed.set(false);
    this.deleting.set(show);
    afterNextRender(
      () => {
        if (!this.dialog().nativeElement.open || this.deleting() !== show) return;
        (show ? this.cancelDelete() : (this.trash() ?? this.nameInput()))?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  protected cancel(event?: Event): void {
    event?.preventDefault();
    if (this.busy()) return;
    if (this.deleting()) this.confirmDelete(false);
    else this.dialog().nativeElement.close();
  }

  open(item: CollectionSummary | null = null): void {
    if (this.busy()) return;
    this.item.set(item);
    this.name.set(item?.name ?? '');
    this.failed.set(false);
    this.deleting.set(false);
    this.dialog().nativeElement.showModal();
    afterNextRender(
      () => {
        if (this.dialog().nativeElement.open) this.nameInput()?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  protected save(event: Event): void {
    event.preventDefault();
    if (!this.valid() || this.deleting()) return;
    const item = this.item();
    const name = this.name();
    void this.submit(
      item
        ? { action: 'rename', collection_id: item.id, name }
        : { action: 'create', name, entry_id: null },
    );
  }

  protected async submit(change: CollectionChange): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    try {
      const applied = await this.apply()(change);
      if (this.lifetime.destroyed) return;
      if (applied) {
        this.dialog().nativeElement.close();
        return;
      }
    } catch {
      // Keep the draft and the active step on refusal.
    } finally {
      this.busy.set(false);
    }
    if (this.lifetime.destroyed) return;
    this.failed.set(true);
    afterNextRender(
      () => {
        if (this.dialog().nativeElement.open)
          (this.deleting() ? this.cancelDelete() : this.nameInput())?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }
}
