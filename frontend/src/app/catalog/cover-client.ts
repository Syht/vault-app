import { Injectable } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import type {
  CoverRef,
  CoverScope,
  CoverTarget,
  ExternalThumbnail,
  ExternalThumbnailRequest,
  PreparedCover,
  ProfileContext,
  RebindExternalPreviewRequest,
} from '../native/generated/contracts';

type ImageEntry = {
  readers: number;
  url?: string;
  ready: Promise<string | null>;
};
type CoverLease = { ready: Promise<string | null>; release: () => void };

@Injectable({ providedIn: 'root' })
export class CoverClient {
  private readonly images = new Map<string, ImageEntry>();
  private running = 0;
  private readonly waiting: (() => void)[] = [];
  private thumbnails = Promise.resolve();
  private thumbnailGeneration = Date.now() * 1024;
  private readonly recentThumbnails = new Map<
    string,
    { image: ExternalThumbnail; expires: number }
  >();

  private thumbnailKey({ media_type, reference }: ExternalThumbnailRequest): string {
    return JSON.stringify([
      media_type,
      reference.provider,
      reference.namespace,
      reference.external_id,
    ]);
  }

  cachedThumbnail(request: ExternalThumbnailRequest): ExternalThumbnail | undefined {
    const entry = this.recentThumbnails.get(this.thumbnailKey(request));
    return entry && entry.expires > Date.now() ? entry.image : undefined;
  }

  cancelThumbnails(): void {
    this.thumbnailGeneration++;
    void invoke('cancel_external_thumbnails', { generation: this.thumbnailGeneration }).catch(
      () => undefined,
    );
  }

  externalThumbnail(
    request: ExternalThumbnailRequest,
    isCurrent: () => boolean,
  ): Promise<ExternalThumbnail | null> {
    const generation = this.thumbnailGeneration;
    const current = () => generation === this.thumbnailGeneration && isCurrent();
    const result = this.thumbnails
      .then(() =>
        current()
          ? (this.cachedThumbnail(request) ??
            invoke<ExternalThumbnail | null>('read_external_thumbnail', { request, generation }))
          : null,
      )
      .then((image) => {
        if (!image || !current()) return null;
        const key = this.thumbnailKey(request);
        if (!this.recentThumbnails.has(key) && this.recentThumbnails.size >= 24) {
          const oldest = this.recentThumbnails.keys().next().value;
          if (oldest !== undefined) this.recentThumbnails.delete(oldest);
        }
        this.recentThumbnails.set(key, { image, expires: Date.now() + 300_000 });
        return image;
      })
      .catch(() => null);
    this.thumbnails = result.then(() => undefined);
    return result;
  }

  prepare(target: CoverTarget, expected: ProfileContext | null): Promise<PreparedCover | null> {
    return invoke('prepare_cover', { request: { target, expected } });
  }

  prepareExternal(request: RebindExternalPreviewRequest): Promise<PreparedCover | null> {
    return invoke('prepare_external_cover', { request });
  }

  async preview(token: string): Promise<string> {
    return this.objectUrl(await invoke<ArrayBuffer>('read_prepared_cover', { request: { token } }));
  }

  discard(token: string): void {
    void invoke('discard_prepared_cover', { request: { token } }).catch(() => undefined);
  }

  acquire(
    mediaId: string,
    scope: CoverScope,
    ref: CoverRef,
    expected: ProfileContext | null,
  ): CoverLease {
    const key = JSON.stringify([mediaId, scope, ref.revision, expected]);
    let item = this.images.get(key);
    if (!item) {
      this.evict(47);
      if (this.images.size >= 48) return { ready: Promise.resolve(null), release: () => undefined };
      const entry: ImageEntry = { readers: 0, ready: Promise.resolve(null) };
      this.images.set(key, entry);
      entry.ready = Promise.resolve()
        .then(() =>
          this.schedule(async () => {
            if (!entry.readers) return null;
            const bytes = await invoke<ArrayBuffer>('read_cover', {
              request: { media_id: mediaId, scope, revision: ref.revision, expected },
            });
            if (!entry.readers) return null;
            entry.url = this.objectUrl(bytes);
            return entry.url;
          }),
        )
        .catch(() => null);
      item = entry;
    }
    const entry = item;
    this.images.delete(key);
    this.images.set(key, entry);
    entry.readers++;
    let released = false;
    return {
      ready: entry.ready,
      release: () => {
        if (released) return;
        released = true;
        entry.readers--;
        if (!entry.readers && (scope === 'personal' || !entry.url)) this.remove(key, entry);
        this.evict(32);
      },
    };
  }

  private schedule(work: () => Promise<string | null>): Promise<string | null> {
    return new Promise((resolve, reject) => {
      const start = () => {
        this.running++;
        void work()
          .then(resolve, reject)
          .finally(() => {
            this.running--;
            this.waiting.shift()?.();
          });
      };
      if (this.running < 4) start();
      else if (this.waiting.length < 48) this.waiting.push(start);
      else resolve(null);
    });
  }

  private evict(limit: number): void {
    for (const [key, entry] of this.images) {
      if (this.images.size <= limit) return;
      if (!entry.readers) this.remove(key, entry);
    }
  }

  private remove(key: string, entry: ImageEntry): void {
    if (this.images.get(key) !== entry) return;
    this.images.delete(key);
    if (entry.url) URL.revokeObjectURL(entry.url);
  }

  private objectUrl(bytes: ArrayBuffer): string {
    return URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }));
  }
}
