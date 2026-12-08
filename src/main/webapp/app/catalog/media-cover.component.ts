import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';

import { MEDIA_TYPES } from 'app/config/media-types';
import { CatalogMedia } from './catalog.model';

@Component({
  standalone: true,
  selector: 'jhi-media-cover',
  imports: [FontAwesomeModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="media-cover" [class.media-cover-full]="fullSize()" [attr.data-media-type]="media().mediaType" aria-hidden="true">
      @if (source(); as image) {
        <img [src]="image" [attr.loading]="fullSize() ? 'eager' : 'lazy'" decoding="async" alt="" (error)="useFallback(image)" />
      } @else {
        @if (icon(); as mediaIcon) {
          <fa-icon [icon]="mediaIcon"></fa-icon>
        }
      }
    </div>
  `,
  styleUrl: './media-cover.component.scss',
})
export class MediaCoverComponent {
  readonly media = input.required<Pick<CatalogMedia, 'mediaType' | 'coverImage' | 'thumbnail'>>();
  readonly fullSize = input(false);

  protected readonly icon = computed(() => MEDIA_TYPES.find(media => media.value.toLowerCase() === this.media().mediaType)?.icon);
  protected readonly source = computed(() => this.sources().find(source => !this.failedSources().includes(source)));

  private readonly sources = computed(() => {
    const { coverImage, thumbnail } = this.media();
    const images = this.fullSize() ? [coverImage, thumbnail] : [thumbnail, coverImage];
    return images.map(imageSource).filter(source => source !== null);
  });
  private readonly failedSources = signal<readonly string[]>([]);

  protected useFallback(source: string): void {
    this.failedSources.update(failed => [...failed.filter(image => this.sources().includes(image)), source]);
  }
}

export function imageSource(base64: string | null | undefined): string | null {
  if (!base64) {
    return null;
  }

  let signature: string;
  try {
    signature = atob(base64.slice(0, 16));
  } catch {
    return null;
  }

  if (signature.startsWith('\x89PNG\r\n\x1a\n')) {
    return `data:image/png;base64,${base64}`;
  }
  if (signature.startsWith('\xff\xd8\xff')) {
    return `data:image/jpeg;base64,${base64}`;
  }
  if (signature.startsWith('GIF87a') || signature.startsWith('GIF89a')) {
    return `data:image/gif;base64,${base64}`;
  }
  if (signature.startsWith('RIFF') && signature.slice(8) === 'WEBP') {
    return `data:image/webp;base64,${base64}`;
  }
  if (signature.slice(4) === 'ftypavif') {
    return `data:image/avif;base64,${base64}`;
  }
  if (signature.startsWith('BM')) {
    return `data:image/bmp;base64,${base64}`;
  }
  return null;
}
