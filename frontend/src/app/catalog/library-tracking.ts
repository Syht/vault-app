import { Component, DestroyRef, effect, inject, input, signal } from '@angular/core';
import type {
  MediaType,
  Tracking,
  TrackingChange,
  TrackingProgress,
} from '../native/generated/contracts';
import { StarRating } from './star-rating';
import { consumptionLabels, consumptionStatuses, personalRating } from './tracking-display';

type Unit = 'page' | 'volume' | 'chapter' | 'season' | 'episode';
const unitsByType: Record<MediaType, readonly Unit[]> = {
  BOOK: ['page'],
  COMICS: ['volume'],
  MANGA: ['chapter'],
  ANIME: ['season', 'episode'],
  SERIES: ['season', 'episode'],
  FILM: [],
};
const maxPosition = 2147483647;
const emptyDraft = (): Record<Unit, string> => ({
  page: '',
  volume: '',
  chapter: '',
  season: '',
  episode: '',
});

@Component({
  selector: 'app-library-tracking',
  imports: [StarRating],
  templateUrl: './library-tracking.html',
  styleUrl: './library-tracking.scss',
})
export class LibraryTracking {
  readonly tracking = input.required<Tracking>();
  readonly mediaType = input.required<MediaType>();
  readonly unavailable = input(false);
  readonly save = input.required<(entryId: string, change: TrackingChange) => Promise<boolean>>();
  private readonly lifetime = inject(DestroyRef);
  protected readonly statuses = consumptionStatuses;
  protected readonly labels = consumptionLabels;
  protected readonly ratingLabel = personalRating;
  protected readonly maxPosition = maxPosition;
  protected readonly draft = signal(emptyDraft());
  protected readonly invalid = signal(false);
  protected readonly pendingProgress = signal(false);
  protected readonly pendingStatus = signal(false);
  protected readonly ratingIntent = signal<number | null | undefined>(undefined);
  protected readonly errors = signal<Partial<Record<TrackingChange['kind'], string>>>({});
  protected readonly message = signal('');
  protected get units(): readonly Unit[] {
    return unitsByType[this.mediaType()];
  }

  private lastProgress = '';
  private ratingRevision = 0;
  private queue = Promise.resolve();

  constructor() {
    effect(() => {
      const entry = this.tracking();
      const key = JSON.stringify([entry.entry_id, entry.progress]);
      if (key !== this.lastProgress) {
        this.lastProgress = key;
        this.syncDraft(entry.progress);
      }
    });
  }

  protected title(unit: Unit): string {
    return unit[0].toUpperCase() + unit.slice(1);
  }

  protected selectStatus(select: HTMLSelectElement): void {
    const status = this.statuses.find((value) => value === select.value);
    if (!status || this.unavailable() || this.pendingStatus()) return;
    this.pendingStatus.set(true);
    this.enqueue({ kind: 'status', status }, 'Status saved.', (ok) => {
      if (!ok) select.value = this.tracking().status;
      this.pendingStatus.set(false);
    });
  }

  protected edit(unit: Unit, value: string): void {
    this.draft.update((draft) => ({ ...draft, [unit]: value }));
    this.invalid.set(false);
  }

  protected step(unit: Unit, delta: number): void {
    const value = Number(this.draft()[unit]);
    const next = Number.isFinite(value) ? Math.trunc(value) + delta : 1;
    this.edit(unit, String(Math.max(1, Math.min(maxPosition, next))));
  }

  protected saveProgress(): void {
    const { page, volume, chapter, season, episode } = this.draft();
    const first = this.units[0];
    if (!first || this.unavailable() || this.pendingProgress()) return;
    const valid = this.units.every((unit) => {
      const value = this.draft()[unit];
      const position = Number(value);
      return /^\d+$/.test(value) && position >= 1 && position <= maxPosition;
    });
    this.invalid.set(!valid);
    if (!valid) return;
    const progress: TrackingProgress =
      first === 'season'
        ? { kind: 'episode', season: Number(season), episode: Number(episode) }
        : first === 'page'
          ? { kind: 'page', page: Number(page) }
          : first === 'volume'
            ? { kind: 'volume', volume: Number(volume) }
            : { kind: 'chapter', chapter: Number(chapter) };
    this.commitProgress(progress);
  }

  protected clearProgress(): void {
    if (!this.unavailable() && !this.pendingProgress()) this.commitProgress(null);
  }

  private commitProgress(progress: TrackingProgress | null): void {
    this.invalid.set(false);
    this.pendingProgress.set(true);
    this.enqueue(
      { kind: 'progress', progress },
      progress ? 'Progress saved.' : 'Progress cleared.',
      (ok) => {
        if (ok) this.syncDraft(this.tracking().progress);
        this.pendingProgress.set(false);
      },
    );
  }

  protected changeRating(value: number | null): void {
    if (this.unavailable()) return;
    const revision = ++this.ratingRevision;
    this.ratingIntent.set(value);
    this.enqueue(
      { kind: 'rating', rating_half_points: value },
      value === null ? 'Rating cleared.' : 'Rating saved.',
      () => {
        if (revision === this.ratingRevision) this.ratingIntent.set(undefined);
      },
    );
  }

  protected get displayedRating(): number | null {
    const intent = this.ratingIntent();
    return intent === undefined ? this.tracking().rating_half_points : intent;
  }

  private syncDraft(progress: TrackingProgress | null): void {
    const draft = emptyDraft();
    switch (progress?.kind) {
      case 'page':
        draft.page = String(progress.page);
        break;
      case 'volume':
        draft.volume = String(progress.volume);
        break;
      case 'chapter':
        draft.chapter = String(progress.chapter);
        break;
      case 'episode':
        draft.season = String(progress.season);
        draft.episode = String(progress.episode);
        break;
    }
    this.draft.set(draft);
    this.invalid.set(false);
  }

  private enqueue(change: TrackingChange, success: string, settled: (ok: boolean) => void): void {
    const entryId = this.tracking().entry_id;
    this.errors.update((errors) => ({ ...errors, [change.kind]: undefined }));
    this.message.set('');
    this.queue = this.queue.then(async () => {
      if (this.lifetime.destroyed || this.tracking().entry_id !== entryId) return;
      let ok = false;
      try {
        ok = await this.save()(entryId, change);
        if (!this.lifetime.destroyed && ok) {
          this.errors.update((errors) => ({ ...errors, [change.kind]: undefined }));
          this.message.set(success);
        }
      } catch {
        if (!this.lifetime.destroyed) {
          this.errors.update((errors) => ({
            ...errors,
            [change.kind]: 'Could not save this change. Please try again.',
          }));
        }
      } finally {
        if (!this.lifetime.destroyed) settled(ok);
      }
    });
  }
}
