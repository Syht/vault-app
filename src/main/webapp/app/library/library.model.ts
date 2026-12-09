import { CatalogMedia, CatalogQuery } from 'app/catalog/catalog.model';
import { MediaType } from 'app/config/media-types';

export const PROGRESS_STATES = ['TO_CONSUME', 'IN_PROGRESS', 'FINISHED', 'DROPPED'] as const;
export type ProgressState = (typeof PROGRESS_STATES)[number];

export const PROGRESS_STATE_LABELS: Record<ProgressState, string> = {
  TO_CONSUME: 'To consume',
  IN_PROGRESS: 'In progress',
  FINISHED: 'Finished',
  DROPPED: 'Dropped',
};

export const PROGRESS_FIELDS = {
  anime: ['season', 'episode'],
  book: ['page'],
  comics: ['volume'],
  film: [],
  manga: ['chapter'],
  series: ['season', 'episode'],
} as const satisfies Record<CatalogMedia['mediaType'], readonly string[]>;

export type ProgressField = (typeof PROGRESS_FIELDS)[CatalogMedia['mediaType']][number];
export const PROGRESS_FIELD_LABELS: Record<ProgressField, string> = {
  page: 'Page',
  volume: 'Volume',
  chapter: 'Chapter',
  season: 'Season',
  episode: 'Episode',
};

export type ProgressPosition = { page: number } | { volume: number } | { chapter: number } | { season: number; episode: number };

export interface LibraryEntry extends Partial<Record<ProgressField, number | null>> {
  readonly media: CatalogMedia;
  readonly progressState: ProgressState;
  readonly personalRating?: number | null;
}

export interface LibraryQuery extends Pick<CatalogQuery, 'page' | 'size' | 'title' | 'mediaType'> {
  readonly progressState: ProgressState | null;
}

export interface LibraryPage {
  readonly entries: readonly LibraryEntry[];
  readonly totalCount: number;
}

export interface LibrarySummary {
  readonly total: number;
  readonly byStatus: Readonly<Record<ProgressState, number>>;
  readonly byMediaType: Readonly<Record<MediaType, number>>;
}
