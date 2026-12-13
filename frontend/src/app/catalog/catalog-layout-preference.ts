import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class CatalogLayoutPreference {
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly storageKey = 'vault.catalog.layout';
  private readonly choice = signal(this.restore());
  readonly grid = this.choice.asReadonly();

  setGrid(grid: boolean): void {
    this.choice.set(grid);
    try {
      this.window?.localStorage.setItem(this.storageKey, grid ? 'grid' : 'list');
    } catch {
      // The selected layout remains applied to the current window.
    }
  }

  private restore(): boolean {
    try {
      return this.window?.localStorage.getItem(this.storageKey) !== 'list';
    } catch {
      return true;
    }
  }
}
