import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, booleanAttribute, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Params, RouterLink } from '@angular/router';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faCheck, faPlus, faStar } from '@fortawesome/free-solid-svg-icons';
import { finalize } from 'rxjs';

import { LibraryEntry, PROGRESS_FIELDS, PROGRESS_FIELD_LABELS, PROGRESS_STATE_LABELS } from 'app/library/library.model';
import { LibraryService } from 'app/library/library.service';
import { CatalogMedia } from './catalog.model';
import { MediaCoverComponent } from './media-cover.component';
import { MEDIA_TYPE_LABELS, mediaLabel } from './media-labels';

export type CatalogView = 'grid' | 'list';

@Component({
  standalone: true,
  selector: 'jhi-media-card',
  imports: [RouterLink, DatePipe, DecimalPipe, FontAwesomeModule, MediaCoverComponent],
  templateUrl: './media-card.component.html',
  styleUrl: './media-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MediaCardComponent {
  readonly media = input.required<CatalogMedia>();
  readonly view = input<CatalogView>('grid');
  readonly queryParams = input<Params>();
  readonly tracking = input<LibraryEntry>();
  readonly journey = input(false, { transform: booleanAttribute });

  protected readonly typeLabels = MEDIA_TYPE_LABELS;
  protected readonly label = mediaLabel;
  protected readonly star = faStar;
  protected readonly check = faCheck;
  protected readonly plus = faPlus;
  protected readonly adding = signal(false);
  protected readonly addFailed = signal(false);
  protected readonly displayedWork = computed(() => {
    const updated = this.updated();
    const media = this.media();
    return updated?.id === media.id ? updated : media;
  });
  protected readonly stateLabels = PROGRESS_STATE_LABELS;
  protected readonly position = computed(() => {
    const tracking = this.tracking();
    if (!tracking) {
      return '';
    }
    return PROGRESS_FIELDS[tracking.media.mediaType]
      .filter(field => tracking[field] != null)
      .map(field => `${PROGRESS_FIELD_LABELS[field]} ${tracking[field]}`)
      .join(' · ');
  });

  private readonly library = inject(LibraryService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly updated = signal<CatalogMedia | null>(null);

  protected addToLibrary(link: HTMLAnchorElement): void {
    const id = this.media().id;
    this.adding.set(true);
    this.addFailed.set(false);
    this.library
      .enqueueMutation(id, () => this.library.add(id))
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.adding.set(false)),
      )
      .subscribe({
        next: entry => {
          this.updated.set({ ...entry.media, inLibrary: true });
          link.focus({ preventScroll: true });
        },
        error: () => this.addFailed.set(true),
      });
  }
}
