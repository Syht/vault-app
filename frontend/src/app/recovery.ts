import { Component, inject } from '@angular/core';
import { I18n } from './i18n/i18n';
import { PortableImport } from './portable-import';
import { ThemePreference } from './theme-preference';

@Component({
  selector: 'app-root',
  imports: [PortableImport],
  template: `
    <main class="page recovery-page">
      <section aria-labelledby="recovery-title">
        <h1 id="recovery-title">{{ i18n.t('portability.recoveryTitle') }}</h1>
        <p>{{ i18n.t('portability.recoveryHelp') }}</p>
        <app-portable-import mode="recovery" />
      </section>
    </main>
  `,
  styles: `
    .recovery-page {
      max-width: 46rem;
      margin-inline: auto;
      padding-block: 1.5rem;
    }
    h1 {
      margin-block: 0 0.4rem;
    }
    p {
      margin-block: 0 1.4rem;
    }
  `,
})
export class Recovery {
  protected readonly i18n = inject(I18n);

  constructor() {
    inject(ThemePreference);
  }
}
