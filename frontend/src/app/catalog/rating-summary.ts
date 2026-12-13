import { Component, computed, input } from '@angular/core';
import { personalRating, sharedRating } from './tracking-display';

@Component({
  selector: 'app-rating-summary',
  template: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
      <path d="m12 2.8 2.8 5.7 6.3.9-4.6 4.5 1.1 6.3-5.6-3-5.6 3 1.1-6.3-4.6-4.5 6.3-.9z" />
    </svg>
    <strong>{{ display() }}{{ detailed() ? ' / 10' : '' }}</strong>
    <span>{{ label() }}</span>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: baseline;
      gap: 0.26rem;
      color: var(--muted);
      font-size: 0.83rem;
      white-space: nowrap;
    }
    svg {
      align-self: center;
      flex: none;
      width: 0.95rem;
      height: 0.95rem;
      stroke-width: 1.7;
      stroke-linejoin: round;
    }
    svg,
    strong {
      color: var(--rating-gold);
    }
    strong {
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class RatingSummary {
  readonly kind = input.required<'personal' | 'shared'>();
  readonly value = input.required<number>();
  readonly detailed = input(false);

  protected readonly display = computed(() =>
    this.kind() === 'personal' ? personalRating(this.value()) : sharedRating(this.value()),
  );
  protected readonly label = computed(() =>
    this.kind() === 'personal' ? 'My rating' : this.detailed() ? 'Shared average' : 'Average',
  );
}
