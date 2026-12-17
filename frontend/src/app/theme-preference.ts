import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

type Brightness = 'light' | 'dark';
type AppearanceMode = Brightness | 'system';

export const appearancePalettes = [
  'indigo',
  'ocean',
  'forest',
  'amber',
  'graphite',
  'lagoon',
  'terracotta',
  'garnet',
  'dusty-rose',
  'plum',
] as const;

type AppearancePalette = (typeof appearancePalettes)[number];

@Injectable({ providedIn: 'root' })
export class ThemePreference {
  private readonly root = inject(DOCUMENT).documentElement;
  private readonly window = this.root.ownerDocument.defaultView;
  private readonly themeKey = this.root.dataset['themeStorage'] ?? 'vault.theme';
  private readonly paletteKey = this.root.dataset['paletteStorage'] ?? 'vault.palette';
  private readonly scheme = this.window?.matchMedia?.('(prefers-color-scheme: dark)');
  private readonly system = signal<Brightness>(this.scheme?.matches ? 'dark' : 'light');
  private readonly selectedMode = signal<AppearanceMode>(this.restoreMode());
  private readonly selectedPalette = signal<AppearancePalette>(this.restorePalette());

  readonly mode = this.selectedMode.asReadonly();
  readonly palette = this.selectedPalette.asReadonly();
  readonly current = computed(() => {
    const mode = this.mode();
    return mode === 'system' ? this.system() : mode;
  });

  constructor() {
    this.apply();
    const updateSystem = (event: MediaQueryListEvent) =>
      this.system.set(event.matches ? 'dark' : 'light');
    this.scheme?.addEventListener('change', updateSystem);
    inject(DestroyRef).onDestroy(() => this.scheme?.removeEventListener('change', updateSystem));
  }

  toggle(): void {
    this.setMode(this.current() === 'dark' ? 'light' : 'dark');
  }

  setMode(mode: AppearanceMode): void {
    this.selectedMode.set(mode);
    this.apply();
    this.persist(this.themeKey, mode === 'system' ? null : mode);
  }

  setPalette(palette: AppearancePalette): void {
    this.selectedPalette.set(palette);
    this.apply();
    this.persist(this.paletteKey, palette);
  }

  reset(): void {
    this.selectedMode.set('system');
    this.selectedPalette.set('indigo');
    this.apply();
    this.persist(this.themeKey, null);
    this.persist(this.paletteKey, null);
  }

  private restoreMode(): AppearanceMode {
    const mode = this.read(this.themeKey);
    return mode === 'light' || mode === 'dark' ? mode : 'system';
  }

  private restorePalette(): AppearancePalette {
    const palette = this.read(this.paletteKey);
    return appearancePalettes.find((candidate) => candidate === palette) ?? 'indigo';
  }

  private apply(): void {
    const mode = this.mode();
    if (mode === 'system') delete this.root.dataset['theme'];
    else this.root.dataset['theme'] = mode;
    this.root.dataset['palette'] = this.palette();
  }

  private read(key: string): string | null {
    try {
      return this.window?.localStorage.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  private persist(key: string, value: string | null): void {
    try {
      if (value === null) this.window?.localStorage.removeItem(key);
      else this.window?.localStorage.setItem(key, value);
    } catch {
      // The selected appearance remains applied to the current window.
    }
  }
}
