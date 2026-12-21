import { Component, computed, inject, input } from '@angular/core';
import { formatPersonalRating, formatSharedRating } from '../i18n/formats';
import { I18n } from '../i18n/i18n';

@Component({
  selector: 'app-rating-summary',
  host: { '[class.detailed]': 'detailed()' },
  template: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
      <path d="m12 2.8 2.8 5.7 6.3.9-4.6 4.5 1.1 6.3-5.6-3-5.6 3 1.1-6.3-4.6-4.5 6.3-.9z" />
    </svg>
    <strong>{{ display() }}</strong>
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
    :host(.detailed) {
      flex-wrap: wrap;
      min-width: 0;
    }
    :host(.detailed) span {
      white-space: normal;
    }
    svg {
      align-self: center;
      flex: none;
      width: 0.95rem;
      height: 0.95rem;
      stroke-width: 1.7;
      stroke-linejoin: round;
    }
    svg {
      color: var(--rating-gold);
    }
    strong {
      color: var(--rating-value);
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class RatingSummary {
  readonly kind = input.required<'personal' | 'shared'>();
  readonly value = input.required<number>();
  readonly detailed = input(false);

  private readonly i18n = inject(I18n);
  protected readonly display = computed(() => {
    const format = this.kind() === 'personal' ? formatPersonalRating : formatSharedRating;
    const rating = format(this.value(), this.i18n.language());
    return this.detailed() ? this.i18n.t('tracking.ratingScale', { rating }) : rating;
  });
  protected readonly label = computed(() =>
    this.i18n.t(
      this.kind() === 'personal'
        ? 'tracking.myRating'
        : this.detailed()
          ? 'tracking.sharedAverage'
          : 'tracking.average',
    ),
  );
}
