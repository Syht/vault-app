import {
  Component,
  ElementRef,
  afterRenderEffect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink, type NavigationExtras } from '@angular/router';
import { I18n } from '../i18n/i18n';
import { addedMessage } from './media-display';

// Retain only the destination of a confirmed operation. A retry cannot replay the write.
export class WorkWriteResult {
  readonly status = signal<'failed' | 'cancelled' | null>(null);

  constructor(
    private readonly router: Router,
    readonly listPath: string,
    private readonly destination: string[],
    readonly extras: NavigationExtras,
    readonly kind: 'saved' | 'interrupted' | 'deleted' = 'saved',
  ) {
    if (kind === 'interrupted') this.status.set('cancelled');
    else void this.open();
  }

  async open(): Promise<void> {
    this.status.set(null);
    // Let another navigation finish. Only a surviving view can offer a retry.
    if (this.router.currentNavigation()) {
      this.status.set('cancelled');
      return;
    }
    try {
      if (!(await this.router.navigate(this.destination, this.extras)))
        this.status.set('cancelled');
    } catch {
      this.status.set('failed');
    }
  }
}

@Component({
  selector: 'app-work-write-result',
  imports: [RouterLink],
  template: `
    @let result = outcome();
    @if (result.status() && !router.currentNavigation()) {
      <section>
        <div id="write-result" role="status">
          <strong>{{ i18n.t(message()) }}</strong>
          @if (libraryOutcome() && result.status() === 'failed') {
            {{ i18n.t('catalog.detailsFailed') }}
          }
          @if (coverIgnored()) {
            <p>
              {{ i18n.t('catalog.theSelectedCoverWasNotAppliedToTheExistingWorkOrLibraryEntry') }}
            </p>
          }
        </div>
        <div class="actions">
          @let back =
            i18n.t(
              result.listPath === '/library'
                ? 'catalog.backToMyLibrary'
                : result.listPath === '/catalog'
                  ? 'catalog.backToCatalog'
                  : 'collection.return'
            );
          <button
            #retry
            type="button"
            class="primary"
            aria-describedby="write-result"
            (click)="result.status() && result.open()"
          >
            {{ result.kind === 'deleted' ? back : i18n.t('catalog.openDetails') }}
          </button>
          @if (result.kind !== 'deleted') {
            <a class="secondary" [routerLink]="result.listPath" queryParamsHandling="preserve">{{
              back
            }}</a>
          }
        </div>
      </section>
    }
  `,
  styles: `
    section {
      max-width: 38rem;
      margin: 1rem auto;
      padding: 1rem;
      line-height: 1.5;
      border: 1px solid var(--border);
      border-inline-start: 4px solid var(--accent);
      border-radius: var(--radius);
      background: var(--hover-surface);
    }
    .actions {
      display: flex;
      gap: 0.75rem;
      margin-top: 1rem;
      flex-wrap: wrap;
    }
  `,
})
export class WorkWriteNotice {
  readonly outcome = input.required<WorkWriteResult>();
  protected readonly i18n = inject(I18n);
  protected readonly router = inject(Router);
  private readonly retry = viewChild<ElementRef<HTMLButtonElement>>('retry');

  constructor() {
    afterRenderEffect(() => this.retry()?.nativeElement.focus());
  }

  protected libraryOutcome() {
    const info = this.outcome().extras.info;
    return typeof info === 'string' && info.startsWith('library:')
      ? addedMessage(info.split(':')[1])
      : '';
  }

  protected message() {
    const result = this.outcome();
    const failed = result.status() === 'failed';
    if (result.kind === 'deleted')
      return failed ? 'catalog.deletedListFailed' : 'catalog.deletedTitle';
    const library = this.libraryOutcome();
    if (library) return library;
    const info = result.extras.info;
    if (typeof info === 'string' && info.startsWith('catalog:reused')) {
      return failed
        ? 'catalog.existingDetailsFailed'
        : 'catalog.existingWorkConfirmedInTheSharedCatalog';
    }
    return failed ? 'catalog.savedDetailsFailed' : 'catalog.savedTitle';
  }

  protected coverIgnored(): boolean {
    const info = this.outcome().extras.info;
    return typeof info === 'string' && info.endsWith(':cover-ignored');
  }
}
