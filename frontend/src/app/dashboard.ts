import { Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { invoke } from '@tauri-apps/api/core';
import { MediaPortrait } from './catalog/media-portrait';
import { RatingSummary } from './catalog/rating-summary';
import { consumptionLabels, progressLabel } from './catalog/tracking-display';
import type { DashboardSummary, MediaType } from './native/generated/contracts';
import { NativeClient } from './native/native-client';

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, MediaPortrait, RatingSummary],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard {
  private readonly native = inject(NativeClient);
  private readonly attempt = signal(0);
  private readonly response = signal<{ key: string; data: DashboardSummary | null } | null>(null);
  private readonly key = computed(() => {
    const active = this.native.activeContext();
    return active ? JSON.stringify([active.profile_id, active.generation, this.attempt()]) : null;
  });
  protected readonly result = computed(() => {
    const response = this.response();
    return response?.key === this.key() ? response : null;
  });
  protected readonly consumptionLabels = consumptionLabels;
  protected readonly progressLabel = progressLabel;
  protected readonly types: Record<MediaType, string> = {
    ANIME: 'Anime',
    BOOK: 'Book',
    COMICS: 'Comics',
    MANGA: 'Manga',
    FILM: 'Film',
    SERIES: 'Series',
  };

  constructor() {
    effect((cleanup) => {
      const expected = this.native.activeContext();
      const key = this.key();
      if (!expected || key === null) return;
      let active = true;
      cleanup(() => {
        active = false;
      });
      const publish = (data: DashboardSummary | null) => {
        if (active && this.key() === key) this.response.set({ key, data });
      };
      void invoke<DashboardSummary>('get_dashboard', { request: { expected } }).then(publish, () =>
        publish(null),
      );
    });
  }

  protected retry(): void {
    this.attempt.update((attempt) => attempt + 1);
  }
}
