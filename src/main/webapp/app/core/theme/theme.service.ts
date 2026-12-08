import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, Signal, computed, inject, signal } from '@angular/core';

type Theme = 'light' | 'dark';
export type ThemePreference = Theme | 'system';

const STORAGE_KEY = 'vault.theme';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly preference: Signal<ThemePreference>;
  readonly resolvedTheme: Signal<Theme>;

  private readonly document = inject(DOCUMENT);
  private readonly browser = this.document.defaultView;
  private readonly systemTheme =
    typeof this.browser?.matchMedia === 'function' ? this.browser.matchMedia('(prefers-color-scheme: dark)') : undefined;
  private readonly prefersDark = signal(this.systemTheme?.matches ?? false);
  private readonly selectedPreference = signal<ThemePreference>(this.readPreference());

  constructor() {
    this.preference = this.selectedPreference.asReadonly();
    this.resolvedTheme = computed(() => {
      const preference = this.preference();
      return preference === 'system' ? (this.prefersDark() ? 'dark' : 'light') : preference;
    });
    this.applyTheme();
    const listener = (event: MediaQueryListEvent): void => {
      this.prefersDark.set(event.matches);
      this.applyTheme();
    };
    this.systemTheme?.addEventListener('change', listener);
    inject(DestroyRef).onDestroy(() => this.systemTheme?.removeEventListener('change', listener));
  }

  setPreference(preference: ThemePreference): void {
    this.selectedPreference.set(preference);
    this.applyTheme();
    try {
      this.browser?.localStorage.setItem(STORAGE_KEY, preference);
    } catch {
      // The selected theme remains available for this session if storage is blocked.
    }
  }

  private readPreference(): ThemePreference {
    try {
      const preference = this.browser?.localStorage.getItem(STORAGE_KEY);
      if (preference === 'light' || preference === 'dark') {
        return preference;
      }
    } catch {
      // Fall back to the operating system preference if storage is blocked.
    }
    return 'system';
  }

  private applyTheme(): void {
    this.document.documentElement.dataset.bsTheme = this.resolvedTheme();
  }
}
