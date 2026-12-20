import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../i18n/i18n';
import { NativeClient } from '../native/native-client';
import type {
  CollectionChange,
  CollectionSummary,
  ProfileContext,
} from '../native/generated/contracts';
import { CatalogClient } from './catalog-client';
import { CollectionEditor, collectionName } from './collection-editor';

@Component({
  imports: [RouterLink, CollectionEditor],
  templateUrl: './collections.html',
  styleUrl: './sagas.scss',
  styles: `
    .collections-page {
      max-inline-size: none;
    }
    .collections-page .saga-heading {
      margin-block: 0 1.25rem;
    }
  `,
})
export class Collections {
  protected readonly i18n = inject(I18n);
  private readonly native = inject(NativeClient);
  protected readonly context = this.native.activeContext;
  private readonly client = inject(CatalogClient);
  protected readonly search = signal('');
  protected readonly collections = signal<CollectionSummary[]>([]);
  protected readonly ready = signal(false);
  protected readonly failed = signal(false);
  protected readonly visible = computed(() =>
    this.collections().filter(({ name }) =>
      collectionName(name).includes(collectionName(this.search())),
    ),
  );

  constructor() {
    effect(() => {
      const expected = this.native.activeContext();
      untracked(() => {
        this.search.set('');
        this.ready.set(false);
        this.collections.set([]);
        if (expected) void this.load(expected);
      });
    });
  }

  private async load(expected: ProfileContext): Promise<void> {
    this.failed.set(false);
    try {
      const items = await this.client.listCollections(expected);
      if (this.native.activeContext() === expected) this.collections.set(items);
    } catch {
      if (this.native.activeContext() === expected) this.failed.set(true);
    } finally {
      if (this.native.activeContext() === expected) this.ready.set(true);
    }
  }

  protected readonly change = async (change: CollectionChange): Promise<boolean> => {
    const expected = this.native.activeContext();
    if (!expected || !this.ready()) return false;
    await this.client.changeCollection(expected, change);
    if (this.native.activeContext() !== expected) return false;
    await this.load(expected);
    return true;
  };
}
