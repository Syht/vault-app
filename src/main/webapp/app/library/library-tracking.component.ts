import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faMinus, faPlus, faStar, faUser, faXmark } from '@fortawesome/free-solid-svg-icons';
import { EMPTY, Observable, Subject, catchError, concatMap, finalize, switchMap, tap } from 'rxjs';

import { CatalogCoverService } from 'app/catalog/catalog-cover.service';
import { MAX_COVER_BYTES } from 'app/catalog/cover-file';
import { CatalogMedia } from 'app/catalog/catalog.model';
import { CatalogService } from 'app/catalog/catalog.service';
import {
  LibraryEntry,
  PROGRESS_FIELDS,
  PROGRESS_STATES,
  PROGRESS_STATE_LABELS,
  ProgressField,
  ProgressPosition,
  ProgressState,
} from './library.model';
import { LibraryService } from './library.service';

const MAX_POSITION = 2_147_483_647;
const EMPTY_POSITION = { page: null, volume: null, chapter: null, season: null, episode: null };

export interface TrackingSummary {
  readonly id: number;
  readonly inLibrary: boolean;
  readonly overallRating?: number | null;
  readonly averageUnavailable?: boolean;
}

interface TrackingMutation {
  readonly request: () => Observable<unknown>;
  readonly failureMessage: string;
  readonly restore?: () => void;
  readonly settled?: () => void;
}

@Component({
  standalone: true,
  selector: 'jhi-library-tracking',
  imports: [DecimalPipe, ReactiveFormsModule, FontAwesomeModule],
  templateUrl: './library-tracking.component.html',
  styleUrl: './library-tracking.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LibraryTrackingComponent implements OnInit {
  readonly media = input.required<CatalogMedia>();
  readonly summaryChange = output<TrackingSummary>();

  protected readonly user = faUser;
  protected readonly star = faStar;
  protected readonly plus = faPlus;
  protected readonly minus = faMinus;
  protected readonly clear = faXmark;
  protected readonly stateLabels = PROGRESS_STATE_LABELS;
  protected readonly statuses = PROGRESS_STATES;
  protected readonly maxPosition = MAX_POSITION;
  protected readonly stars = Array.from({ length: 10 }, (_, index) => index);
  protected readonly rating = signal<number | null>(null);
  protected readonly displayedRating = computed(() => this.ratingPreview() ?? this.rating());
  protected readonly fields = computed<readonly ProgressField[]>(() => PROGRESS_FIELDS[this.media().mediaType]);
  protected readonly entry = signal<LibraryEntry | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly pending = signal(0);
  protected readonly membershipBusy = signal(false);
  protected readonly confirming = signal(false);
  protected readonly mutationError = signal('');
  protected readonly coverError = signal('');
  protected readonly coverBusy = signal(false);
  protected readonly averageError = signal(false);
  protected readonly averageRefreshing = signal(false);
  protected readonly positionInvalid = signal(false);
  protected readonly status = new FormControl<ProgressState>('TO_CONSUME', { nonNullable: true });
  protected readonly progress = new FormGroup({
    page: new FormControl<number | null>(null),
    volume: new FormControl<number | null>(null),
    chapter: new FormControl<number | null>(null),
    season: new FormControl<number | null>(null),
    episode: new FormControl<number | null>(null),
  });

  private readonly library = inject(LibraryService);
  private readonly catalog = inject(CatalogService);
  private readonly covers = inject(CatalogCoverService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('trackingTitle');
  private readonly confirmCancel = viewChild<ElementRef<HTMLButtonElement>>('confirmCancel');
  private readonly removeButton = viewChild<ElementRef<HTMLButtonElement>>('removeButton');
  private readonly loads = new Subject<number>();
  private readonly ratingPreview = signal<number | null>(null);
  private ratingPointer: { id: number; control: HTMLElement } | null = null;
  private statusRevision = 0;
  private ratingRevision = 0;
  private progressRevision = 0;
  private destroyed = false;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });

    this.loads
      .pipe(
        switchMap(id =>
          this.library.get(id).pipe(
            tap(entry => this.initializeEntry(entry)),
            catchError((error: unknown) => {
              if (error instanceof HttpErrorResponse && error.status === 404) {
                this.publishSummary(false, this.media().overallRating);
              } else {
                this.loadFailed.set(true);
              }
              return EMPTY;
            }),
            finalize(() => this.loading.set(false)),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe();

    this.status.valueChanges.pipe(takeUntilDestroyed()).subscribe(value => this.saveStatus(value));
    this.progress.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.progressRevision++;
      this.positionInvalid.set(false);
    });
  }

  ngOnInit(): void {
    if (this.media().inLibrary) {
      this.loadEntry();
    }
  }

  protected loadEntry(): void {
    this.loadFailed.set(false);
    this.loading.set(true);
    this.loads.next(this.media().id);
  }

  protected add(): void {
    this.membershipBusy.set(true);
    this.enqueue({
      request: () =>
        this.library.add(this.media().id).pipe(
          tap(entry => {
            this.initializeEntry(entry);
            this.focusAfterRender(() => this.heading().nativeElement);
          }),
          finalize(() => this.membershipBusy.set(false)),
        ),
      failureMessage: 'The work could not be added to your library. Try again.',
    });
  }

  protected askToRemove(): void {
    this.confirming.set(true);
    this.focusAfterRender(() => this.confirmCancel()?.nativeElement);
  }

  protected cancelRemoval(): void {
    this.confirming.set(false);
    this.focusAfterRender(() => this.removeButton()?.nativeElement);
  }

  protected selectPersonalCover(event: Event): void {
    const control = event.target as HTMLInputElement;
    const file = control.files?.item(0);
    control.value = '';
    if (!file || this.coverBusy() || this.membershipBusy()) {
      return;
    }

    this.coverError.set('');
    if (file.size > MAX_COVER_BYTES) {
      this.coverError.set('Choose a cover at most 10 MiB.');
      return;
    }
    const type = file.type || (/\.png$/i.test(file.name) ? 'image/png' : /\.jpe?g$/i.test(file.name) ? 'image/jpeg' : '');
    if (type !== 'image/png' && type !== 'image/jpeg') {
      this.coverError.set('Choose a JPEG or PNG cover.');
      return;
    }

    this.savePersonalCover(file.type ? file : file.slice(0, file.size, type));
  }

  protected restoreSharedCover(): void {
    if (!this.coverBusy() && !this.membershipBusy()) {
      this.savePersonalCover(null);
    }
  }

  protected remove(): void {
    this.membershipBusy.set(true);
    this.status.disable({ emitEvent: false });
    this.cancelRatingPointer();
    this.progress.disable({ emitEvent: false });
    this.enqueue({
      request: () =>
        this.library.remove(this.media().id).pipe(
          tap(() => {
            this.entry.set(null);
            this.confirming.set(false);
            this.focusAfterRender(() => this.heading().nativeElement);
          }),
          concatMap(() => this.refreshAverage()),
          finalize(() => {
            this.membershipBusy.set(false);
            this.status.enable({ emitEvent: false });
            this.progress.enable({ emitEvent: false });
          }),
        ),
      failureMessage: 'The work could not be removed from your library. Try again.',
    });
  }

  protected step(field: ProgressField, change: -1 | 1): void {
    const control = this.progress.controls[field];
    const next = Math.trunc((control.value ?? 0) + change);
    control.setValue(Math.min(MAX_POSITION, Math.max(1, next)));
  }

  protected saveProgress(): void {
    const progress = this.readPosition();
    if (!progress) {
      this.positionInvalid.set(true);
      return;
    }

    const revision = ++this.progressRevision;
    this.enqueue({
      request: () =>
        this.library.updateProgress(this.media().id, progress).pipe(
          tap(entry => {
            this.acceptEntry(entry);
            if (revision === this.progressRevision) {
              this.syncProgress(entry);
            }
          }),
        ),
      failureMessage: 'Your progress could not be saved. Try again.',
    });
  }

  protected clearProgress(): void {
    const revision = ++this.progressRevision;
    this.positionInvalid.set(false);
    this.enqueue({
      request: () =>
        this.library.clearProgress(this.media().id).pipe(
          tap(() => {
            this.entry.update(entry => entry && { ...entry, ...EMPTY_POSITION });
            if (revision === this.progressRevision) {
              this.progress.reset(EMPTY_POSITION, { emitEvent: false });
            }
          }),
        ),
      failureMessage: 'Your progress could not be cleared. Try again.',
    });
  }

  protected retryAverage(): void {
    this.enqueue({ request: () => this.refreshAverage(), failureMessage: '' });
  }

  protected startRatingPointer(event: PointerEvent, control: HTMLElement): void {
    if (this.membershipBusy() || this.ratingPointer != null || !event.isPrimary || event.button !== 0) {
      return;
    }

    event.preventDefault();
    control.focus({ preventScroll: true });
    control.setPointerCapture(event.pointerId);
    this.ratingPointer = { id: event.pointerId, control };
    this.ratingPreview.set(this.ratingAt(event, control));
  }

  protected moveRatingPointer(event: PointerEvent, control: HTMLElement): void {
    if (
      !this.membershipBusy() &&
      (this.ratingPointer?.id === event.pointerId ||
        (this.ratingPointer == null && event.isPrimary && event.pointerType !== 'touch' && event.buttons === 0))
    ) {
      this.ratingPreview.set(this.ratingAt(event, control));
    }
  }

  protected leaveRatingPointer(): void {
    if (this.ratingPointer == null) {
      this.ratingPreview.set(null);
    }
  }

  protected finishRatingPointer(event: PointerEvent, control: HTMLElement): void {
    if (this.ratingPointer?.id === event.pointerId) {
      this.cancelRatingPointer();
      this.saveRating(this.ratingAt(event, control));
    }
  }

  protected cancelRatingPointer(event?: PointerEvent): void {
    const pointer = this.ratingPointer;
    if (!event || pointer?.id === event.pointerId) {
      this.ratingPointer = null;
      this.ratingPreview.set(null);
      if (pointer?.control.hasPointerCapture(pointer.id)) {
        pointer.control.releasePointerCapture(pointer.id);
      }
    }
  }

  protected rateWithKeyboard(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.ratingPointer != null || this.ratingPreview() != null) {
        event.preventDefault();
      }
      this.cancelRatingPointer();
      return;
    }

    const current = this.rating();
    let next: number;
    switch (event.key) {
      case 'Home':
        next = 1;
        break;
      case 'End':
        next = 10;
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        next = Math.max(1, (current ?? 1) - 0.5);
        break;
      case 'ArrowRight':
      case 'ArrowUp':
        next = Math.min(10, (current ?? 0.5) + 0.5);
        break;
      default:
        return;
    }

    event.preventDefault();
    if (this.ratingPointer == null) {
      this.ratingPreview.set(null);
      this.saveRating(next);
    }
  }

  protected clearRating(): void {
    this.cancelRatingPointer();
    this.saveRating(null);
  }

  private savePersonalCover(file: Blob | null): void {
    const id = this.media().id;
    this.coverError.set('');
    this.coverBusy.set(true);
    this.enqueue({
      request: () =>
        (file ? this.covers.replacePersonal(id, file) : this.covers.removePersonal(id)).pipe(
          tap(() => this.entry.update(entry => entry && { ...entry, media: { ...entry.media, hasPersonalCover: file != null } })),
        ),
      failureMessage: file
        ? 'Your personal cover could not be saved. Check that the image is a valid JPEG or PNG.'
        : 'Your personal cover could not be removed. Try again.',
      settled: () => this.coverBusy.set(false),
    });
  }

  private ratingAt(event: PointerEvent, control: HTMLElement): number {
    const { left, width } = control.getBoundingClientRect();
    const halves = Math.ceil(((event.clientX - left) / width) * 20);
    return Math.max(1, Math.min(10, halves / 2));
  }

  private saveStatus(value: ProgressState): void {
    const revision = ++this.statusRevision;
    this.enqueue({
      request: () => this.library.updateProgressState(this.media().id, value).pipe(tap(entry => this.acceptEntry(entry))),
      failureMessage: 'Your consumption status could not be saved. Try again.',
      restore: () => {
        const entry = this.entry();
        if (entry && revision === this.statusRevision) {
          this.status.setValue(entry.progressState, { emitEvent: false });
        }
      },
    });
  }

  private saveRating(value: number | null): void {
    if (this.membershipBusy() || value === this.rating()) {
      return;
    }

    this.rating.set(value);
    const revision = ++this.ratingRevision;
    const id = this.media().id;
    this.enqueue({
      request: () =>
        value == null
          ? this.library.clearRating(id).pipe(
              tap(() => this.entry.update(entry => entry && { ...entry, personalRating: null })),
              concatMap(() => this.refreshAverage()),
            )
          : this.library.updateRating(id, value).pipe(tap(entry => this.acceptEntry(entry))),
      failureMessage: 'Your rating could not be saved. Try again.',
      restore: () => {
        if (revision === this.ratingRevision) {
          this.rating.set(this.entry()?.personalRating ?? null);
        }
      },
    });
  }

  private readPosition(): ProgressPosition | null {
    const { page, volume, chapter, season, episode } = this.progress.getRawValue();
    switch (this.media().mediaType) {
      case 'book':
        return isPosition(page) ? { page } : null;
      case 'comics':
        return isPosition(volume) ? { volume } : null;
      case 'manga':
        return isPosition(chapter) ? { chapter } : null;
      case 'anime':
      case 'series':
        return isPosition(season) && isPosition(episode) ? { season, episode } : null;
      case 'film':
        return null;
    }
  }

  private enqueue(mutation: TrackingMutation): void {
    this.mutationError.set('');
    this.pending.update(count => count + 1);
    this.library
      .enqueueMutation(this.media().id, mutation.request)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.pending.update(count => count - 1);
          mutation.settled?.();
        }),
      )
      .subscribe({
        error: () => {
          mutation.restore?.();
          this.mutationError.set(mutation.failureMessage);
        },
      });
  }

  private initializeEntry(entry: LibraryEntry): void {
    this.acceptEntry(entry);
    this.status.setValue(entry.progressState, { emitEvent: false });
    this.rating.set(entry.personalRating ?? null);
    this.syncProgress(entry);
  }

  private acceptEntry(entry: LibraryEntry): void {
    this.entry.set(entry);
    this.averageError.set(false);
    this.publishSummary(true, entry.media.overallRating);
  }

  private syncProgress(entry: LibraryEntry): void {
    this.progress.setValue(
      {
        page: entry.page ?? null,
        volume: entry.volume ?? null,
        chapter: entry.chapter ?? null,
        season: entry.season ?? null,
        episode: entry.episode ?? null,
      },
      { emitEvent: false },
    );
  }

  private refreshAverage(): Observable<CatalogMedia> {
    this.averageError.set(false);
    this.averageRefreshing.set(true);
    this.publishSummary(this.entry() != null, undefined, true);
    return this.catalog.get(String(this.media().id)).pipe(
      tap(media => {
        this.entry.update(entry => entry && { ...entry, media });
        this.publishSummary(media.inLibrary ?? this.entry() != null, media.overallRating);
      }),
      catchError(() => {
        this.averageError.set(true);
        return EMPTY;
      }),
      finalize(() => this.averageRefreshing.set(false)),
    );
  }

  private publishSummary(inLibrary: boolean, overallRating?: number | null, averageUnavailable = false): void {
    if (!this.destroyed) {
      this.summaryChange.emit({ id: this.media().id, inLibrary, overallRating, averageUnavailable });
    }
  }

  private focusAfterRender(target: () => HTMLElement | undefined): void {
    if (!this.destroyed) {
      afterNextRender(() => target()?.focus(), { injector: this.injector });
    }
  }
}

function isPosition(value: number | null): value is number {
  return value != null && Number.isInteger(value) && value >= 1 && value <= MAX_POSITION;
}
