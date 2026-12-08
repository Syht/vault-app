import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Params, RouterLink } from '@angular/router';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faCheck, faStar } from '@fortawesome/free-solid-svg-icons';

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

  protected readonly typeLabels = MEDIA_TYPE_LABELS;
  protected readonly label = mediaLabel;
  protected readonly star = faStar;
  protected readonly check = faCheck;
}
