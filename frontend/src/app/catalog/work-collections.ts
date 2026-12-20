import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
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
        if (expected) void this.load(entry);
      });
    });
  }

  private async load(entry: string, change?: CollectionChange): Promise<boolean> {
    const expected = this.native.activeContext();
    if (!expected || entry !== this.entryId()) return false;
    const current = () => this.native.activeContext() === expected && this.entryId() === entry;
    this.busy.set(true);
    this.failed.set(false);
    try {
      if (change) await this.client.changeCollection(expected, change);
      const items = await this.client.listCollections(expected, entry);
      if (!current()) return false;
      this.collections.set(items);
      return true;
    } catch {
      if (current()) this.failed.set(true);
      return false;
    } finally {
      if (current()) this.busy.set(false);
    }
  }

  protected open(dialog: HTMLDialogElement): void {
    this.search.set('');
    dialog.showModal();
  }

  protected async change(change: CollectionChange, dialog?: HTMLDialogElement): Promise<void> {
    if (!this.busy() && (await this.load(this.entryId(), change))) dialog?.close();
  }
}
