import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { I18n } from '../i18n/i18n';
import type { StaticMessageKey } from '../i18n/messages';
import type {
  MediaType,
  ProfileContext,
  SortCriterion,
  SortKey,
  SortScope,
} from '../native/generated/contracts';
import { CatalogClient } from './catalog-client';

const criteria = {
  title: ['catalog.title'],
  release_date: ['sort.releaseDate'],
  shared_mean_rating: ['sort.sharedRating'],
  personal_rating: ['sort.personalRating', null, 'library'],
  media_type: ['catalog.type'],
  release_state: ['sort.releaseState'],
  consumption_status: ['catalog.consumptionStatus', null, 'library'],
  book_page_count: ['sort.pageCount', 'BOOK'],
  book_author: ['catalog.author', 'BOOK'],
  film_duration: ['catalog.durationMinutes', 'FILM'],
  film_director: ['catalog.director', 'FILM'],
  series_seasons_count: ['sort.seasonCount', 'SERIES'],
  series_episodes_count: ['sort.episodeCount', 'SERIES'],
  series_episode_duration: ['sort.episodeDuration', 'SERIES'],
  anime_seasons_count: ['sort.seasonCount', 'ANIME'],
  anime_episodes_count: ['sort.episodeCount', 'ANIME'],
  anime_episode_duration: ['sort.episodeDuration', 'ANIME'],
  manga_chapters_count: ['sort.chapterCount', 'MANGA'],
  manga_volume_count: ['sort.volumeCount', 'MANGA'],
  manga_author: ['catalog.mangaka', 'MANGA'],
  comics_volume_count: ['sort.volumeCount', 'COMICS'],
  comics_author: ['catalog.scenarist', 'COMICS'],
} as const satisfies Record<
  SortCriterion,
  readonly [StaticMessageKey, (MediaType | null)?, SortScope?]
>;

const summaryLabels: Partial<Record<SortCriterion, StaticMessageKey>> = {
  shared_mean_rating: 'sort.sharedRatingShort',
  release_date: 'sort.releaseDateShort',
  series_episode_duration: 'sort.episodeDurationShort',
  anime_episode_duration: 'sort.episodeDurationShort',
  book_page_count: 'catalog.pages',
  series_seasons_count: 'catalog.seasons',
  series_episodes_count: 'catalog.episodes',
  anime_seasons_count: 'catalog.seasons',
  anime_episodes_count: 'catalog.episodes',
  manga_chapters_count: 'catalog.chapters',
  manga_volume_count: 'catalog.volumes',
  comics_volume_count: 'catalog.volumes',
};

@Component({
  imports: [NgTemplateOutlet],
  selector: 'app-catalog-ordering',
  templateUrl: './catalog-ordering.html',
  styleUrl: './catalog-ordering.scss',
})
export class CatalogOrdering {
  private readonly client = inject(CatalogClient);
  protected readonly i18n = inject(I18n);
  readonly context = input.required<ProfileContext | null>();
  readonly scope = input.required<SortScope>();
  readonly mediaType = input.required<MediaType | null>();
  readonly applied = output<void>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly saved = signal<SortKey[]>([]);
  protected readonly draft = signal<SortKey[]>([]);
  protected readonly pending = signal(false);
  protected readonly ready = signal(false);
  readonly canOpen = computed(() => this.ready() && !this.pending());
  protected readonly failed = signal(false);
  private revision = 0;
  protected readonly active = computed(() =>
    this.saved().filter((key) => this.applicable(key.criterion)),
  );
  protected readonly available = computed(() =>
    (Object.keys(criteria) as SortCriterion[]).filter(
      (criterion) =>
        this.applicable(criterion) && !this.draft().some((key) => key.criterion === criterion),
    ),
  );

  constructor() {
    effect(() => {
      const expected = this.context();
      const scope = this.scope();
      const revision = ++this.revision;
      this.dialog().nativeElement.close();
      this.saved.set([]);
      this.failed.set(false);
      this.pending.set(false);
      this.ready.set(false);
      if (expected) void this.load(expected, scope, revision);
    });
  }

  private async load(expected: ProfileContext, scope: SortScope, revision: number): Promise<void> {
    try {
      const keys = await this.client.readSort({ expected, scope });
      if (revision !== this.revision) return;
      this.saved.set(keys);
      this.ready.set(true);
    } catch {
      if (revision === this.revision) this.failed.set(true);
    }
  }

  protected retry(): void {
    const expected = this.context();
    if (!expected) return;
    this.failed.set(false);
    void this.load(expected, this.scope(), ++this.revision);
  }

  protected applicable(criterion: SortCriterion): boolean {
    const [, media, scope] = criteria[criterion];
    return (!media || media === this.mediaType()) && (!scope || scope === this.scope());
  }

  protected label(criterion: SortCriterion): string {
    return this.i18n.t(criteria[criterion][0]);
  }

  protected summaryLabel(criterion: SortCriterion): string {
    return this.i18n.t(summaryLabels[criterion] ?? criteria[criterion][0]);
  }

  protected directionAction(key: SortKey): string {
    const direction = this.i18n.t(
      key.direction === 'ascending' ? 'sort.ascending' : 'sort.descending',
    );
    return this.i18n.t('sort.reverseDirection', {
      criterion: this.label(key.criterion),
      direction,
    });
  }

  open(): void {
    this.draft.set(this.saved());
    this.failed.set(false);
    this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    if (!this.pending()) this.dialog().nativeElement.close();
  }

  protected add(criterion: SortCriterion): void {
    if (this.available().includes(criterion)) {
      this.draft.update((keys) => [...keys, { criterion, direction: 'ascending' }]);
    }
  }

  protected remove(criterion: SortCriterion, immediate = false): void {
    const keys = (immediate ? this.saved() : this.draft()).filter(
      (key) => key.criterion !== criterion,
    );
    if (immediate) void this.persist(keys);
    else this.draft.set(keys);
  }

  protected flip(criterion: SortCriterion, immediate = false): void {
    const keys: SortKey[] = (immediate ? this.saved() : this.draft()).map((key) =>
      key.criterion !== criterion
        ? key
        : {
            ...key,
            direction: key.direction === 'ascending' ? 'descending' : 'ascending',
          },
    );
    if (immediate) void this.persist(keys);
    else this.draft.set(keys);
  }

  protected move(index: number, step: number): void {
    const keys = [...this.draft()];
    const target = index + step;
    if (target < 0 || target >= keys.length) return;
    [keys[index], keys[target]] = [keys[target], keys[index]];
    this.draft.set(keys);
  }

  protected async persist(keys: SortKey[]): Promise<void> {
    const expected = this.context();
    if (!expected || this.pending()) return;
    const scope = this.scope();
    const revision = this.revision;
    this.pending.set(true);
    this.failed.set(false);
    try {
      await this.client.replaceSort({ expected, scope, keys });
      if (revision !== this.revision || expected !== this.context() || scope !== this.scope())
        return;
      this.saved.set(keys);
      this.dialog().nativeElement.close();
      this.applied.emit();
    } catch {
      if (revision === this.revision) this.failed.set(true);
    } finally {
      if (revision === this.revision) this.pending.set(false);
    }
  }
}
