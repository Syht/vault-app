import { Component, computed, inject, input, model, output } from '@angular/core';
import { formatPersonalRating } from '../i18n/formats';
import { I18n } from '../i18n/i18n';

@Component({
  selector: 'app-star-rating',
  template: `
    <div
      class="stars"
      role="slider"
      [attr.tabindex]="disabled() ? -1 : 0"
      [attr.aria-disabled]="disabled()"
      [attr.aria-label]="i18n.t('tracking.myRating')"
      aria-valuemin="1"
      aria-valuemax="10"
      [attr.aria-valuenow]="(shown() || 2) / 2"
      [attr.aria-valuetext]="ratingText()"
      (pointerdown)="start($event)"
      (pointermove)="move($event)"
      (pointerup)="finish($event)"
      (pointerleave)="leave()"
      (pointercancel)="cancel($event)"
      (lostpointercapture)="cancel($event)"
      (keydown)="key($event)"
      (blur)="leave()"
    >
      @for (star of stars; track star) {
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            [attr.d]="shape"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linejoin="round"
          />
          @if (shown() > star) {
            <path [attr.d]="shape" fill="var(--rating-fill)" [class.half]="shown() === star + 1" />
            <path
              [attr.d]="shape"
              fill="none"
              stroke="var(--rating-fill-outline)"
              stroke-width="1.5"
              stroke-linejoin="round"
            />
          }
        </svg>
      }
    </div>
  `,
  styles: `
    .stars {
      display: grid;
      grid-template-columns: repeat(10, minmax(0, 1fr));
      max-width: 24rem;
      min-height: 2.75rem;
      align-items: center;
      color: var(--rating-gold);
      cursor: pointer;
      touch-action: pan-y;
      user-select: none;
    }
    .stars:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 0.2rem;
      border-radius: 0.35rem;
    }
    svg {
      width: 100%;
      max-width: 1.8rem;
      justify-self: center;
      pointer-events: none;
    }
    .half {
      clip-path: inset(0 50% 0 0);
    }
  `,
})
export class StarRating {
  readonly rating = input.required<number | null>();
  readonly disabled = input(false);
  readonly rated = output<number>();
  protected readonly i18n = inject(I18n);
  protected readonly stars = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18];
  protected readonly shape =
    'm12 2.8 2.8 5.7 6.3.9-4.6 4.5 1.1 6.3-5.6-3-5.6 3 1.1-6.3-4.6-4.5 6.3-.9z';
  readonly preview = model<number | null>(null);
  protected readonly shown = computed(() => this.preview() ?? this.rating() ?? 0);
  protected readonly ratingText = computed(() => {
    const value = this.shown();
    return value === 0
      ? this.i18n.t('tracking.noRating')
      : this.i18n.t('tracking.accessibleRating', {
          rating: formatPersonalRating(value, this.i18n.language()),
        });
  });
  private pointer: { id: number; target: HTMLElement } | null = null;

  protected start(event: PointerEvent): void {
    if (this.disabled() || !event.isPrimary || event.button !== 0 || this.pointer) return;
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    this.pointer = { id: event.pointerId, target };
    this.preview.set(this.ratingAt(event, target));
  }

  protected move(event: PointerEvent): void {
    if (this.disabled()) return;
    if (
      this.pointer?.id === event.pointerId ||
      (!this.pointer && event.isPrimary && event.pointerType !== 'touch' && event.buttons === 0)
    ) {
      this.preview.set(this.ratingAt(event, event.currentTarget as HTMLElement));
    }
  }

  protected finish(event: PointerEvent): void {
    if (this.pointer?.id !== event.pointerId) return;
    const value = this.ratingAt(event, this.pointer.target);
    this.cancel();
    if (!this.disabled()) this.rated.emit(value);
  }

  protected leave(): void {
    if (!this.pointer) this.preview.set(null);
  }

  protected cancel(event?: PointerEvent): void {
    const pointer = this.pointer;
    if (event && pointer?.id !== event.pointerId) return;
    this.pointer = null;
    this.preview.set(null);
    if (pointer?.target.hasPointerCapture(pointer.id)) {
      pointer.target.releasePointerCapture(pointer.id);
    }
  }

  protected key(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.pointer || this.preview() !== null) event.preventDefault();
      this.cancel();
      return;
    }
    if (this.disabled() || this.pointer) return;
    const current = this.rating();
    let value: number;
    switch (event.key) {
      case 'Home':
        value = 2;
        break;
      case 'End':
        value = 20;
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        value = Math.max(2, (current ?? 2) - 1);
        break;
      case 'ArrowRight':
      case 'ArrowUp':
        value = Math.min(20, (current ?? 1) + 1);
        break;
      default:
        return;
    }
    event.preventDefault();
    this.preview.set(null);
    this.rated.emit(value);
  }

  private ratingAt(event: PointerEvent, target: HTMLElement): number {
    const { left, width } = target.getBoundingClientRect();
    return Math.max(2, Math.min(20, Math.ceil(((event.clientX - left) / width) * 20)));
  }
}
