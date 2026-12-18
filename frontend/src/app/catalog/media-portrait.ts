import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { CoverClient } from './cover-client';
import { offersProviderCover } from './external-display';
import { NativeClient } from '../native/native-client';
import type { CoverRef, ExternalReference, MediaType } from '../native/generated/contracts';

@Component({
  selector: 'app-media-portrait',
  host: { 'aria-hidden': 'true', '[attr.data-media-type]': 'type()' },
  template: `
    @if (preview() || url() || thumbnail()?.url; as source) {
      <img [src]="source" alt="" (error)="imageFailed()" />
    } @else {
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" focusable="false">
        @switch (type()) {
          @case ('BOOK') {
            <path
              d="M12 5.5C9.2 3.8 5.6 3.5 2.5 4.5v13c3.1-1 6.7-.7 9.5 1 2.8-1.7 6.4-2 9.5-1v-13c-3.1-1-6.7-.7-9.5 1Zm0 0v13"
            />
          }
          @case ('FILM') {
            <path
              d="m3 8 17-3-.6-3L2.4 5 3 8Zm0 0v11a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2V8ZM8 4l2.5 2.7M14 3l2.5 2.7M3 12h17"
            />
          }
          @case ('SERIES') {
            <rect x="3" y="7" width="18" height="13" rx="2" />
            <path d="m8 3 4 4 4-4" />
          }
          @case ('ANIME') {
            <path
              d="M10 3c0 4.4 2.6 7 7 7-4.4 0-7 2.6-7 7 0-4.4-2.6-7-7-7 4.4 0 7-2.6 7-7Zm9 10v6m-3-3h6"
            />
          }
          @case ('MANGA') {
            <path
              d="M6 3h12v18H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm-3 15a3 3 0 0 1 3-3h12M7 7h7m-7 4h5"
            />
          }
          @case ('COMICS') {
            <rect x="3" y="3" width="18" height="18" rx="1.5" />
            <path d="M3 13h18m-8 0v8M6 6h9v4h-5l-3 2v-2H6z" />
          }
        }
      </svg>
    }
  `,
  styles: `
    :host {
      display: grid;
      aspect-ratio: 2 / 3;
      position: relative;
      overflow: hidden;
      place-items: center;
      color: var(--accent);
      background: color-mix(in srgb, var(--portrait-tone, var(--accent)) 14%, var(--surface));
    }
    :host([data-media-type='FILM']) {
      --portrait-tone: #8299ca;
    }
    :host([data-media-type='SERIES']) {
      --portrait-tone: #73aaa6;
    }
    :host([data-media-type='ANIME']) {
      --portrait-tone: #bd90b6;
    }
    :host([data-media-type='MANGA']) {
      --portrait-tone: #b69a68;
    }
    :host([data-media-type='COMICS']) {
      --portrait-tone: #bc828c;
    }
    img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      min-width: 0;
      min-height: 0;
      object-fit: contain;
    }
    svg {
      width: var(--portrait-icon-size, 2rem);
      height: var(--portrait-icon-size, 2rem);
      opacity: 0.9;
    }
  `,
})
export class MediaPortrait implements OnInit, OnDestroy {
  readonly type = input.required<MediaType>();
  readonly mediaId = input<string | null>(null);
  readonly shared = input<CoverRef | null>(null);
  readonly personal = input<CoverRef | null>(null);
  readonly preview = input<string | null>(null);
  readonly externalReference = input<ExternalReference | null>(null);
  readonly eager = input(false);
  protected readonly url = signal<string | null>(null);
  readonly thumbnail = signal<{
    url: string;
    credit: string;
    rights_policy: string;
    source_url: string;
  } | null>(null);
  private readonly visible = signal(false);
  private readonly thumbnailVisible = signal(false);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly native = inject(NativeClient);
  private readonly covers = inject(CoverClient);
  private observer?: IntersectionObserver;

  constructor() {
    effect((cleanup) => {
      const reference = this.externalReference();
      const media_type = this.type();
      const visible = this.thumbnailVisible();
      this.thumbnail.set(null);
      if (!visible || !reference || !offersProviderCover(reference.provider, media_type)) return;
      let active = true;
      let url: string | undefined;
      cleanup(() => {
        active = false;
        if (url) URL.revokeObjectURL(url);
      });
      void this.covers
        .externalThumbnail({ reference, media_type }, () => active)
        .then((image) => {
          if (!image || !active) return;
          const { jpeg, ...credit } = image;
          url = URL.createObjectURL(new Blob([Uint8Array.from(jpeg)], { type: 'image/jpeg' }));
          this.thumbnail.set({ url, ...credit });
        });
    });
    effect((cleanup) => {
      const id = this.mediaId();
      const shared = this.shared();
      const personal = this.personal();
      const expected = personal ? this.native.activeContext() : null;
      this.url.set(null);
      if (!id || this.preview() || (!this.eager() && !this.visible())) return;
      let active = true;
      let release = () => {};
      cleanup(() => {
        active = false;
        release();
      });
      const load = (preferPersonal: boolean) => {
        const ref = preferPersonal ? personal : shared;
        if (!ref) return;
        const lease = this.covers.acquire(
          id,
          preferPersonal ? 'personal' : 'shared',
          ref,
          preferPersonal ? expected : null,
        );
        release = lease.release;
        void lease.ready.then((url) => {
          if (!active) return;
          if (!url && preferPersonal) {
            release();
            load(false);
          } else this.url.set(url);
        });
      };
      load(!!personal && !!expected);
    });
  }

  protected imageFailed(): void {
    this.url.set(null);
    this.thumbnail.set(null);
  }

  ngOnInit(): void {
    if (typeof IntersectionObserver === 'undefined') {
      this.visible.set(true);
      return;
    }
    this.observer = new IntersectionObserver(
      ([entry]) => {
        this.visible.set(entry.isIntersecting);
        if (entry.isIntersecting) this.thumbnailVisible.set(true);
      },
      { rootMargin: this.externalReference() ? '0px' : '180px' },
    );
    this.observer.observe(this.host.nativeElement);
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }
}
