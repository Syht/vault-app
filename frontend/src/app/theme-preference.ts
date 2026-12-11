import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

type Theme = 'light' | 'dark';

@Injectable({ providedIn: 'root' })
export class ThemePreference {
  private readonly root = inject(DOCUMENT).documentElement;
  private readonly storageKey = this.root.dataset['themeStorage'] ?? 'vault.theme';
  private readonly scheme = this.root.ownerDocument.defaultView?.matchMedia?.(
    '(prefers-color-scheme: dark)',
  );
  private readonly system = signal<Theme>(this.scheme?.matches ? 'dark' : 'light');
  private readonly choice = signal(this.restoreChoice());
  readonly current = computed(() => this.choice() ?? this.system());

  constructor() {
    this.applyChoice();
    const updateSystem = (event: MediaQueryListEvent) =>
      this.system.set(event.matches ? 'dark' : 'light');
    this.scheme?.addEventListener('change', updateSystem);
    inject(DestroyRef).onDestroy(() => this.scheme?.removeEventListener('change', updateSystem));
  }

  toggle(): void {
    this.choice.set(this.current() === 'dark' ? 'light' : 'dark');
    this.applyChoice();
    try {
      this.root.ownerDocument.defaultView?.localStorage.setItem(this.storageKey, this.current());
    } catch {
      // The selected theme remains applied to the current window.
    }
  }

  private restoreChoice(): Theme | null {
    let choice = this.root.dataset['theme'];
    if (choice === undefined) {
      try {
        choice =
          this.root.ownerDocument.defaultView?.localStorage.getItem(this.storageKey) ?? undefined;
      } catch {
        // The system theme remains available without storage.
      }
    }
    return choice === 'light' || choice === 'dark' ? choice : null;
  }

  private applyChoice(): void {
    const choice = this.choice();
    if (choice) this.root.dataset['theme'] = choice;
  }
}
