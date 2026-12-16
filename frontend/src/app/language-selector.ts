import { Component, inject } from '@angular/core';
import { I18n } from './i18n/i18n';

@Component({
  selector: 'app-language-selector',
  template: `
    <label>
      <span>{{ i18n.t('settings.language') }}</span>
      <select #language [value]="i18n.language()" (change)="choose(language.value)">
        <option value="en" lang="en" [selected]="i18n.language() === 'en'">English</option>
        <option value="fr" lang="fr" [selected]="i18n.language() === 'fr'">Français</option>
      </select>
    </label>
  `,
  styles: `
    :host {
      display: block;
    }
    label {
      display: grid;
      gap: 0.4rem;
      width: max-content;
      max-width: 100%;
      color: var(--text);
      text-align: start;
    }
    select {
      min-height: 44px;
      padding-inline: 0.6rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      color: var(--text);
      font: inherit;
    }
    select:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
  `,
})
export class LanguageSelector {
  protected readonly i18n = inject(I18n);

  protected choose(language: string): void {
    if (language === 'en' || language === 'fr') this.i18n.setLanguage(language);
  }
}
