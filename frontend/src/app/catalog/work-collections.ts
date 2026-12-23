import {
  afterNextRender,
  ElementRef,
  viewChild,
  Injector,
  DestroyRef,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../i18n/i18n';
import { NativeClient } from '../native/native-client';
import type { CollectionChange, CollectionSummary } from '../native/generated/contracts';
import { CatalogClient } from './catalog-client';
import { collectionName, validCollectionName } from './collection-editor';

@Component({
  selector: 'app-work-collections',
  imports: [RouterLink],
  templateUrl: './work-collections.html',
  styleUrls: ['./sagas.scss', './work-collections.scss'],
})
export class WorkCollections {
  readonly entryId = input.required<string>();
  private readonly native = inject(NativeClient);
  private readonly client = inject(CatalogClient);
  protected readonly i18n = inject(I18n);
  protected readonly collections = signal<CollectionSummary[]>([]);
  protected readonly search = signal('');
  private readonly injector = inject(Injector);
  private readonly addButton = viewChild<ElementRef<HTMLButtonElement>>('addButton');
  private readonly retryButton = viewChild<ElementRef<HTMLButtonElement>>('retryButton');
  private readonly lifetime = inject(DestroyRef);
  protected readonly refreshNeeded = signal(false);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly associated = computed(() =>
    this.collections().filter(({ contains_entry }) => contains_entry),
  );
  protected readonly available = computed(() =>
    this.collections().filter(
      ({ name, contains_entry }) =>
        !contains_entry && collectionName(name).includes(collectionName(this.search())),
    ),
  );
  protected readonly canCreate = computed(() => {
    const name = collectionName(this.search());
    return (
      validCollectionName(this.search()) &&
      !this.collections().some((collection) => collectionName(collection.name) === name)
    );
  });

  constructor() {
    effect(() => {
      const expected = this.native.activeContext();
      const entry = this.entryId();
      untracked(() => {
        this.collections.set([]);
        this.refreshNeeded.set(false);
        this.busy.set(false);
        if (expected) void this.load(entry);
      });
    });
  }

  protected async load(entry: string, change?: CollectionChange): Promise<boolean> {
    const expected = this.native.activeContext();
    if (!expected || entry !== this.entryId()) return false;
    const current = () =>
      !this.lifetime.destroyed &&
      this.native.activeContext() === expected &&
      this.entryId() === entry;
    const retry = this.refreshNeeded();
    this.busy.set(true);
    this.failed.set(false);
    try {
      if (change) {
        await this.client.changeCollection(expected, change);
        if (!current()) return false;
        this.refreshNeeded.set(true);
      }
      const items = await this.client.listCollections(expected, entry);
      if (!current()) return false;
      this.collections.set(items);
      this.refreshNeeded.set(false);
      return true;
    } catch {
      if (current()) {
        if (this.refreshNeeded()) return true;
        this.failed.set(true);
      }
      return false;
    } finally {
      if (current()) {
        this.busy.set(false);
        if (retry || (change && !this.failed())) {
          afterNextRender(
            () => {
              if (current()) (this.retryButton() ?? this.addButton())?.nativeElement.focus();
            },
            { injector: this.injector },
          );
        }
      }
    }
  }

  protected cancelAssociation(dialog: HTMLDialogElement, event?: Event): void {
    event?.preventDefault();
    if (this.busy()) return;
    this.failed.set(false);
    dialog.close();
  }

  protected open(dialog: HTMLDialogElement): void {
    this.search.set('');
    dialog.showModal();
  }

  protected async change(change: CollectionChange, dialog?: HTMLDialogElement): Promise<void> {
    if (!this.busy() && !this.refreshNeeded() && (await this.load(this.entryId(), change)))
      dialog?.close();
  }
}
