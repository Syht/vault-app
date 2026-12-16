import { Component, effect, inject, input, signal } from '@angular/core';
import { I18n } from './i18n/i18n';

const INDICATOR_DELAY_MS = 200;

@Component({
  selector: 'app-pending-indicator',
  template: `
    <div class="pending-overlay" [class.visible]="visible() && pending()">
      <span class="pending-spinner" aria-hidden="true"></span>
    </div>
    <div class="visually-hidden" role="status">
      {{ visible() && pending() ? i18n.t('navigation.working') : '' }}
    </div>
  `,
})
export class PendingIndicator {
  protected readonly i18n = inject(I18n);
  readonly pending = input.required<boolean>();
  protected readonly visible = signal(false);

  constructor() {
    effect((onCleanup) => {
      this.visible.set(false);
      if (!this.pending()) return;
      const timer = setTimeout(() => this.visible.set(true), INDICATOR_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }
}
