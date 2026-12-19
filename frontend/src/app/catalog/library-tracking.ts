import { Component, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { formatPersonalRating } from '../i18n/formats';
import { I18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/messages';
import type {
  MediaType,
  MangaFormat,
  ComicsFormat,
  Tracking,
  TrackingChange,
  TrackingProgress,
} from '../native/generated/contracts';
import { StarRating } from './star-rating';
import { consumptionLabel, consumptionStatuses } from './tracking-display';

type Unit = 'volume' | 'chapter' | 'season' | 'episode';
type TrackingSuccess = Extract<MessageKey, `tracking.${'saved' | 'cleared'}.${string}`>;
const unitsByType: Record<MediaType, readonly Unit[]> = {
  BOOK: [],
  COMICS: ['volume'],
  MANGA: ['chapter'],
  ANIME: ['season', 'episode'],
  SERIES: ['season', 'episode'],
  FILM: [],
};
const maxPosition = 2147483647;
const emptyDraft = (): Record<Unit, string> => ({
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
  readonly format = input<MangaFormat | ComicsFormat | null>(null);
  readonly seasonsCount = input<number | null>(null);
  readonly unavailable = input(false);
  readonly checkWarnings = input<(progress: TrackingProgress) => Promise<string[]>>();
  protected readonly warnedUnits = signal<string[]>([]);
  readonly save = input.required<(entryId: string, change: TrackingChange) => Promise<boolean>>();
  private readonly lifetime = inject(DestroyRef);
  protected readonly statuses = consumptionStatuses;
  protected readonly i18n = inject(I18n);
  protected readonly consumptionLabel = consumptionLabel;
  protected readonly ratingPreview = signal<number | null>(null);
  protected ratingLabel(): string {
    const rating = this.ratingPreview() ?? this.displayedRating;
    return rating === null
      ? this.i18n.t('tracking.notRated')
      : this.i18n.t('tracking.ratingScale', {
          rating: formatPersonalRating(rating, this.i18n.language()),
        });
  }
  protected readonly maxPosition = maxPosition;
  protected readonly draft = signal(emptyDraft());
  protected readonly pendingProgress = signal(0);
  protected readonly pendingStatus = signal(false);
  protected readonly ratingIntent = signal<number | null | undefined>(undefined);
  protected readonly errors = signal<Partial<Record<TrackingChange['kind'], 'tracking.saveError'>>>(
    {},
  );
  protected readonly message = signal<TrackingSuccess | null>(null);
  protected readonly clearFailed = signal(false);
  protected readonly invalidField = signal<Unit | null>(null);
  protected get units(): readonly Unit[] {
    const type = this.mediaType();
    const format = this.format();
    if (format && format !== 'SERIES') return [];
    if (
      (type === 'SERIES' || type === 'ANIME') &&
      this.seasonsCount() === 1 &&
      (!this.savedProgress ||
        (this.savedProgress.kind === 'episode' && this.savedProgress.season === 1))
    ) {
      return ['episode'];
    }
    return unitsByType[type];
  }

  private draftEntryId: string | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private savedProgress: TrackingProgress | null = null;
  private latestProgress?: { key: string; done: Promise<boolean> };
  private ratingRevision = 0;
  private queue = Promise.resolve();

  constructor() {
    this.lifetime.onDestroy(() => this.cancelTimer());
    effect(() => {
      const entry = this.tracking();
      if (entry.entry_id !== this.draftEntryId) {
        this.cancelTimer();
        this.latestProgress = undefined;
        this.savedProgress = entry.progress;
        this.draftEntryId = entry.entry_id;
        this.syncDraft(entry.progress);
      }
    });
    effect((onCleanup) => {
      const check = this.checkWarnings();
      const progress = this.readProgress();
      this.warnedUnits.set([]);
      if (!check || !progress) return;
      let current = true;
      const timer = setTimeout(() => {
        void check(progress)
          .then((fields) => {
            if (current) this.warnedUnits.set(fields);
          })
          .catch(() => undefined);
      }, 500);
      onCleanup(() => {
        current = false;
        clearTimeout(timer);
      });
    });
  }

  protected unitLabel(unit: Unit): string {
    return this.i18n.t(`tracking.unit.${unit}`);
  }

  protected stepLabel(direction: 'increase' | 'decrease', unit: Unit): string {
    return this.i18n.t(`tracking.${direction}.${unit}`);
  }

  protected selectStatus(select: HTMLSelectElement): void {
    const status = this.statuses.find((value) => value === select.value);
    if (!status || this.unavailable() || this.pendingStatus()) return;
    this.pendingStatus.set(true);
    this.enqueue({ kind: 'status', status }, 'tracking.saved.status', (ok) => {
      if (!ok) select.value = this.tracking().status;
      this.pendingStatus.set(false);
    });
  }

  protected edit(unit: Unit, value: string): void {
    this.cancelTimer();
    this.setDraft(unit, value);
    if (this.readProgress()) {
      const entryId = this.tracking().entry_id;
      this.timer = setTimeout(() => {
        if (this.tracking().entry_id === entryId) void this.flushProgress();
      }, 500);
    }
  }

  private setDraft(unit: Unit, value: string): void {
    this.clearFailed.set(false);
    this.invalidField.set(null);
    this.draft.update((draft) => {
      const next = { ...draft, [unit]: value };
      const other = unit === 'season' ? 'episode' : unit === 'episode' ? 'season' : null;
      if (other && !draft[other] && this.validPosition(value)) next[other] = '1';
      return next;
    });
  }

  protected step(unit: Unit, delta: number): void {
    if (this.unavailable()) return;
    const draft = this.draft()[unit];
    if (draft && !this.validPosition(draft)) return;
    const value = Number(draft);
    const next = Math.max(1, Math.min(maxPosition, value + delta));
    if (next !== value) this.setDraft(unit, String(next));
    void this.flushProgress();
  }

  private validPosition(value: string): boolean {
    const position = Number(value);
    return /^\d+$/.test(value) && position >= 1 && position <= maxPosition;
  }

  private readProgress(): TrackingProgress | null {
    const draft = this.draft();
    if (!this.units.length || !this.units.every((unit) => this.validPosition(draft[unit]))) {
      return null;
    }
    switch (this.units[0]) {
      case 'season':
        return { kind: 'episode', season: Number(draft.season), episode: Number(draft.episode) };
      case 'episode':
        return { kind: 'episode', season: 1, episode: Number(draft.episode) };
      case 'volume':
        return { kind: 'volume', volume: Number(draft.volume) };
      default:
        return { kind: 'chapter', chapter: Number(draft.chapter) };
    }
  }

  private cancelTimer(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  protected onBlur(unit: Unit, event: FocusEvent): void {
    if ((event.relatedTarget as HTMLElement | null)?.closest('[data-progress-action]')) return;
    this.confirmField(unit, event.target as HTMLInputElement);
  }

  protected confirmField(unit: Unit, input: HTMLInputElement): void {
    if (input.validity.badInput || (input.value && !this.validPosition(input.value))) {
      this.invalidField.set(unit);
      return;
    }
    void this.flushProgress();
  }

  async flushProgress(): Promise<boolean> {
    this.cancelTimer();
    const progress = this.readProgress();
    if (!progress) return this.latestProgress?.done ?? true;
    if (this.unavailable()) {
      return (
        this.latestProgress?.done ?? JSON.stringify(progress) === JSON.stringify(this.savedProgress)
      );
    }
    return this.commitProgress(progress);
  }

  async flushBeforeLeaving(): Promise<boolean> {
    let draft: ReturnType<typeof emptyDraft>;
    do {
      draft = this.draft();
      if (!(await this.flushProgress())) return false;
    } while (!this.lifetime.destroyed && draft !== this.draft());
    return true;
  }

  protected clearProgress(): void {
    if (this.unavailable()) return;
    this.cancelTimer();
    this.clearFailed.set(false);
    this.syncDraft(null);
    const clearedDraft = this.draft();
    void this.commitProgress(null).then((ok) => {
      if (!ok && !this.lifetime.destroyed && this.draft() === clearedDraft) {
        this.syncDraft(this.savedProgress);
        this.clearFailed.set(true);
      }
    });
  }

  private commitProgress(progress: TrackingProgress | null): Promise<boolean> {
    const key = JSON.stringify(progress);
    if (this.latestProgress?.key === key) return this.latestProgress.done;
    if (!this.latestProgress && key === JSON.stringify(this.savedProgress)) {
      this.errors.update((errors) => ({ ...errors, progress: undefined }));
      return Promise.resolve(true);
    }
    this.pendingProgress.update((count) => count + 1);
    const done = this.enqueue(
      { kind: 'progress', progress },
      progress ? 'tracking.saved.progress' : 'tracking.cleared.progress',
      (ok) => {
        if (ok) this.savedProgress = progress;
        this.pendingProgress.update((count) => count - 1);
        if (this.latestProgress?.done === done) this.latestProgress = undefined;
      },
    );
    this.latestProgress = { key, done };
    return done;
  }

  protected changeRating(value: number | null): void {
    if (this.unavailable()) return;
    const revision = ++this.ratingRevision;
    this.ratingIntent.set(value);
    this.enqueue(
      { kind: 'rating', rating_half_points: value },
      value === null ? 'tracking.cleared.rating' : 'tracking.saved.rating',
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
    this.invalidField.set(null);
    const draft = emptyDraft();
    switch (progress?.kind) {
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
  }

  private enqueue(
    change: TrackingChange,
    success: TrackingSuccess,
    settled: (ok: boolean) => void,
  ): Promise<boolean> {
    const entryId = this.tracking().entry_id;
    this.errors.update((errors) => ({ ...errors, [change.kind]: undefined }));
    this.message.set(null);
    const done = this.queue.then(async () => {
      if (this.lifetime.destroyed || this.tracking().entry_id !== entryId) return false;
      let ok = false;
      try {
        ok = await this.save()(entryId, change);
        if (!this.lifetime.destroyed && ok) {
          this.errors.update((errors) => ({ ...errors, [change.kind]: undefined }));
          this.message.set(success);
        }
      } catch {
        if (!this.lifetime.destroyed) {
          this.message.set(null);
          this.errors.update((errors) => ({
            ...errors,
            [change.kind]: 'tracking.saveError',
          }));
        }
      } finally {
        if (!this.lifetime.destroyed) settled(ok);
      }
      return ok;
    });
    this.queue = done.then(() => undefined);
    return done;
  }
}
