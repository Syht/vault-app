import { Component, effect, input, signal } from '@angular/core';

const INDICATOR_DELAY_MS = 200;

@Component({
  selector: 'app-pending-indicator',
  template: `
    <div class="pending-overlay" [class.visible]="visible() && pending()">
      <span class="pending-spinner" aria-hidden="true"></span>
    </div>
    <div class="visually-hidden" role="status">
      {{ visible() && pending() ? 'Working…' : '' }}
    </div>
  `,
})
export class PendingIndicator {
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
