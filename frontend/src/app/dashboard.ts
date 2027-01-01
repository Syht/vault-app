import { NgTemplateOutlet } from '@angular/common';
import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { WorkShortcut } from './work-shortcut';
import { invoke } from '@tauri-apps/api/core';
import { MediaPortrait } from './catalog/media-portrait';
import { mediaLabel } from './catalog/media-display';
import { RatingSummary } from './catalog/rating-summary';
import { consumptionLabel, progressLabel } from './catalog/tracking-display';
import { formatNumber } from './i18n/formats';
import { I18n } from './i18n/i18n';
import type { DashboardSummary } from './native/generated/contracts';
import { NativeClient } from './native/native-client';

@Component({
  selector: 'app-dashboard',
  imports: [WorkShortcut, NgTemplateOutlet, RouterLink, MediaPortrait, RatingSummary],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard {
  private readonly native = inject(NativeClient);
  private readonly container = viewChild.required<ElementRef<HTMLElement>>('dashboard');
  private readonly limit = signal<number | null>(null);
  protected readonly mobileDevice = /Android/i.test(navigator.userAgent);
  private readonly attempt = signal(0);
  private readonly response = signal<{ key: string; data: DashboardSummary | null } | null>(null);
  private readonly key = computed(() => {
    const active = this.native.activeContext();
    const limit = this.limit();
    return active && limit !== null
      ? JSON.stringify([active.profile_id, active.generation, this.attempt(), limit])
      : null;
  });
  protected readonly result = computed(() => {
    const response = this.response();
    return response?.key === this.key() ? response : null;
  });
  protected readonly i18n = inject(I18n);
  protected readonly consumptionLabel = consumptionLabel;
  protected readonly progressLabel = progressLabel;
  protected readonly mediaLabel = mediaLabel;
  protected readonly formatNumber = formatNumber;

  constructor() {
    effect((cleanup) => {
      const element = this.container().nativeElement;
      const compact = window.matchMedia?.('(max-width: 48rem)');
      let timer: ReturnType<typeof setTimeout>;
      const measure = () => {
        const width = element.getBoundingClientRect().width || window.innerWidth;
        const style = getComputedStyle(element);
        const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
        const content =
          width -
          (Number.parseFloat(style.paddingLeft) || 0) -
          (Number.parseFloat(style.paddingRight) || 0);
        const limit =
          this.mobileDevice || (compact?.matches ?? window.innerWidth <= 768)
            ? 3
            : Math.min(12, Math.max(1, Math.floor((content / rem + 0.75) / 12)));
        this.limit.set(limit);
      };
      const schedule = () => {
        clearTimeout(timer);
        timer = setTimeout(measure, 100);
      };
      measure();
      const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
      observer?.observe(element);
      window.addEventListener('resize', schedule);
      cleanup(() => {
        clearTimeout(timer);
        observer?.disconnect();
        window.removeEventListener('resize', schedule);
      });
    });
    effect((cleanup) => {
      const expected = this.native.activeContext();
      const key = this.key();
      const limit = this.limit();
      if (!expected || key === null || limit === null) return;
      let active = true;
      cleanup(() => {
        active = false;
      });
      const publish = (data: DashboardSummary | null) => {
        if (active && this.key() === key) this.response.set({ key, data });
      };
      void invoke<DashboardSummary>('get_dashboard', { request: { expected, limit } }).then(
        publish,
        () => publish(null),
      );
    });
  }

  protected retry(): void {
    this.attempt.update((attempt) => attempt + 1);
  }
}
