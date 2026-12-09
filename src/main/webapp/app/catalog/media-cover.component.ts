import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';

import { MEDIA_TYPES } from 'app/config/media-types';
import { CatalogCoverService } from './catalog-cover.service';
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
  readonly media = input.required<Pick<CatalogMedia, 'mediaType' | 'hasCover' | 'hasPersonalCover'> & { id?: number }>();
  readonly previewSource = input<string | null>(null);
  readonly fullSize = input(false);
  readonly sharedOnly = input(false);

  protected readonly icon = computed(() => MEDIA_TYPES.find(media => media.value.toLowerCase() === this.media().mediaType)?.icon);
  protected readonly source = computed(() => {
    const remote = this.remote();
    const source = this.previewSource() ?? (remote?.id === this.remoteId() ? remote.url : null);
    return source === this.failedSource() ? null : source;
  });

  private readonly injector = inject(Injector);
  private readonly nearViewport = signal(false);
  private readonly remote = signal<{ id: number; url: string } | null>(null);
  private readonly failedSource = signal<string | null>(null);
  private readonly remoteId = computed(() => {
    const media = this.media();
    return this.nearViewport() && this.previewSource() == null ? (media.id ?? null) : null;
  });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof IntersectionObserver === 'undefined') {
        this.nearViewport.set(true);
        return;
      }
      const observer = new IntersectionObserver(
        entries => {
          if (entries.some(entry => entry.isIntersecting)) {
            this.nearViewport.set(true);
            observer.disconnect();
          }
        },
        { rootMargin: '100px' },
      );
      observer.observe(host.nativeElement);
      destroy.onDestroy(() => observer.disconnect());
    });

    effect(
      onCleanup => {
        const id = this.remoteId();
        if (id == null) {
          this.remote.set(null);
          return;
        }
        const { hasCover, hasPersonalCover } = this.media();
        if (this.sharedOnly() && !hasCover) {
          this.remote.set(null);
          return;
        }
        const covers = this.injector.get(CatalogCoverService);
        const source = this.sharedOnly() ? covers.watch(id) : covers.watchPreferred(id, hasPersonalCover, hasCover);
        const subscription = source.subscribe(url => this.remote.set(url ? { id, url } : null));
        onCleanup(() => subscription.unsubscribe());
      },
      { allowSignalWrites: true },
    );
  }

  protected useFallback(source: string): void {
    this.failedSource.set(source);
  }
}
