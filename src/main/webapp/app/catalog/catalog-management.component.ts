import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Params, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { LibraryService } from 'app/library/library.service';
import { catalogMutationError } from './catalog-mutation-error';
import { CatalogService } from './catalog.service';

@Component({
  standalone: true,
  selector: 'jhi-catalog-management',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './catalog-management.component.html',
  styles: `
    :host {
      display: grid;
      gap: var(--vault-space-2);
      padding: var(--vault-space-3);
      border: 1px solid var(--vault-border);
      border-radius: var(--vault-radius-lg);
      background: var(--vault-surface);
    }
    .management-actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--vault-space-2);
    }
    p {
      margin: 0;
    }
  `,
})
export class CatalogManagementComponent {
  readonly mediaId = input.required<number>();
  readonly back = input.required<{ path: string; queryParams: Params }>();
  readonly inLibrary = input(false);

  protected readonly confirming = signal(false);
  protected readonly deleting = signal(false);
  protected readonly error = signal('');
  protected readonly deleteButton = viewChild<ElementRef<HTMLButtonElement>>('deleteButton');
  protected readonly cancelButton = viewChild<ElementRef<HTMLButtonElement>>('cancelButton');

  private readonly catalog = inject(CatalogService);
  private readonly library = inject(LibraryService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected confirm(): void {
    if (this.inLibrary()) {
      return;
    }
    this.error.set('');
    this.confirming.set(true);
    afterNextRender(() => this.cancelButton()?.nativeElement.focus(), { injector: this.injector });
  }

  protected cancel(): void {
    this.error.set('');
    this.confirming.set(false);
    afterNextRender(() => this.deleteButton()?.nativeElement.focus(), { injector: this.injector });
  }

  protected delete(): void {
    if (!this.confirming() || this.deleting() || this.inLibrary()) {
      return;
    }
    const mediaId = this.mediaId();
    this.error.set('');
    this.deleting.set(true);
    this.library
      .enqueueMutation(mediaId, () => this.catalog.delete(String(mediaId)))
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.deleting.set(false)),
      )
      .subscribe({
        next: () => {
          const back = this.back();
          void this.router.navigate([back.path], { queryParams: back.queryParams });
        },
        error: (error: unknown) => this.error.set(catalogMutationError(error, 'The work could not be deleted. Try again.')),
      });
  }
}
