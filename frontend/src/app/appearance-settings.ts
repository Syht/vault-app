import { Component, DestroyRef, inject } from '@angular/core';
import { I18n } from './i18n/i18n';
import { appearancePalettes, ThemePreference } from './theme-preference';

@Component({
  selector: 'app-appearance-settings',
  templateUrl: './appearance-settings.html',
  styleUrl: './appearance-settings.scss',
})
export class AppearanceSettings {
  protected readonly i18n = inject(I18n);
  protected readonly theme = inject(ThemePreference);
  protected readonly modes = ['light', 'dark', 'system'] as const;
  protected readonly palettes = appearancePalettes;

  protected readonly illustrations = ['panoramas', 'engravings'] as const;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.theme.cancelPreview());
  }

  protected modeLabel(mode: (typeof this.modes)[number]): string {
    return this.i18n.t(`settings.mode.${mode}`);
  }

  protected paletteLabel(palette: (typeof appearancePalettes)[number]): string {
    return this.i18n.t(`settings.palette.${palette}`);
  }
}
