import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faArrowRight, faList, faTableCellsLarge } from '@fortawesome/free-solid-svg-icons';

import { canRequestCatalogPage } from './catalog-query';
import { CatalogView } from './media-card.component';

@Component({
  standalone: true,
  selector: 'jhi-browse-results',
  imports: [FontAwesomeModule],
  templateUrl: './browse-results.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowseResultsComponent {
  readonly name = input.required<'catalog' | 'library'>();
  readonly status = input.required<'loading' | 'error' | 'ready'>();
  readonly visibleCount = input.required<number>();
  readonly totalCount = input.required<number>();
  readonly page = input.required<number>();
  readonly size = input.required<number>();
  readonly filtered = input.required<boolean>();
  readonly view = input.required<CatalogView>();
  readonly viewChange = output<CatalogView>();
  readonly pageChange = output<number>();
  readonly retry = output();

  protected readonly gridIcon = faTableCellsLarge;
  protected readonly listIcon = faList;
  protected readonly previousIcon = faArrowLeft;
  protected readonly nextIcon = faArrowRight;
  protected readonly pageCount = computed(() => Math.ceil(this.totalCount() / this.size()));
  protected readonly hasNextPage = computed(
    () => this.page() + 1 < this.pageCount() && canRequestCatalogPage(this.page() + 1, this.size()),
  );

  protected goToPage(page: number, status: HTMLElement): void {
    status.focus();
    this.pageChange.emit(page);
  }
}
