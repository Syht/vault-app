import { Component, computed, inject } from '@angular/core';
import { I18n } from './i18n/i18n';
import { ThemePreference } from './theme-preference';

@Component({
  selector: 'button[vaultQuickTheme]',
  exportAs: 'vaultQuickTheme',
  host: {
    type: 'button',
    '(click)': 'theme.toggle()',
  },
  template: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
      @if (theme.current() === 'dark') {
        <path d="M18.5 15.4A7.2 7.2 0 0 1 8.6 5.5a7.6 7.6 0 1 0 9.9 9.9Z" />
      } @else {
        <circle cx="12" cy="12" r="4" />
        <path
          d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4"
        />
      }
    </svg>
  `,
})
export class QuickTheme {
  private readonly i18n = inject(I18n);
  protected readonly theme = inject(ThemePreference);
  readonly action = computed(() =>
    this.i18n.t(
      this.theme.current() === 'dark' ? 'navigation.switchLight' : 'navigation.switchDark',
    ),
  );
}
