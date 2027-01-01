import { Component } from '@angular/core';

@Component({
  selector: 'a[vaultWorkShortcut]',
  host: { class: 'primary icon-button' },
  template: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  `,
  styles: 'svg { display: block; inline-size: 1.05rem; }',
})
export class WorkShortcut {}
