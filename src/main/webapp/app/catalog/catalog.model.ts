import { MediaType } from 'app/config/media-types';

export const RELEASE_STATES = ['UPCOMING', 'ONGOING', 'HIATUS', 'COMPLETE', 'CANCELED'] as const;
export type ReleaseState = (typeof RELEASE_STATES)[number];

export const MEDIA_GENRES = [
  'ACTION',
  'ADVENTURE',
  'COMEDY',
  'DRAMA',
  'FANTASY',
  'HORROR',
  'MYSTERY',
  'ROMANCE',
  'SCI-FI',
  'THRILLER',
  'WESTERN',
  'CRIME',
  'HISTORICAL',
  'MUSICAL',
  'BIOGRAPHY',
  'DOCUMENTARY',
  'ANIMATION',
  'FAMILY',
  'WAR',
  'SPORT',
  'SUPERNATURAL',
  'PSYCHOLOGICAL',
  'SLICE OF LIFE',
  'MARTIAL ARTS',
  'MECHA',
  'SUPERHERO',
  'NOIR',
  'CYBERPUNK',
  'POST-APOCALYPTIC',
  'STEAMPUNK',
] as const;
export type MediaGenre = (typeof MEDIA_GENRES)[number];

interface MediaBase {
  id: number;
  title: string;
  description?: string | null;
  releaseDate?: string | null;
  endDate?: string | null;
  genres?: readonly MediaGenre[] | null;
  hasCover: boolean;
  hasPersonalCover: boolean;
  releaseState: ReleaseState;
  overallRating?: number | null;
  inLibrary?: boolean | null;
}

export interface MangaMedia extends MediaBase {
  mediaType: 'manga';
  mangaka?: string | null;
  illustrator?: string | null;
  chaptersCount?: number | null;
  volumeCount?: number | null;
  demographic?: 'SHONEN' | 'SEINEN' | 'SHOJO' | 'JOSEI' | null;
}

export interface SeriesMedia extends MediaBase {
  mediaType: 'series';
  seasonsCount?: number | null;
  episodesCount?: number | null;
  showrunner?: string | null;
  network?: string | null;
  episodeFormat?: 'VARIABLE_LENGTH' | 'FIVE_MIN' | 'TEN_MIN' | 'TWENTY_MIN' | 'THIRTY_MIN' | 'FORTY_MIN' | 'FIFTY_MIN' | null;
}

export interface FilmMedia extends MediaBase {
  mediaType: 'film';
  director?: string | null;
  duration?: number | null;
  boxOffice?: number | null;
  budget?: number | null;
  saga?: string | null;
}

export interface ComicsMedia extends MediaBase {
  mediaType: 'comics';
  scenarist?: string | null;
  illustrator?: string | null;
  volumeCount?: number | null;
  colorist?: string | null;
  publisher?: string | null;
}

export interface BookMedia extends MediaBase {
  mediaType: 'book';
  author?: string | null;
  edition?: string | null;
  pageCount?: number | null;
}

export interface AnimeMedia extends MediaBase {
  mediaType: 'anime';
  studio?: string | null;
  episodesCount?: number | null;
  adaptedFrom?: 'MANGA' | 'LIGHT_NOVEL' | 'VISUAL_NOVEL' | 'VIDEO_GAME' | 'WEBTOON' | 'ANIME_ORIGINAL' | 'DRAMA' | null;
}

export type CatalogMedia = AnimeMedia | BookMedia | ComicsMedia | FilmMedia | MangaMedia | SeriesMedia;

type WritableMedia<T extends CatalogMedia> = T extends CatalogMedia
  ? Omit<T, 'id' | 'overallRating' | 'inLibrary' | 'hasCover' | 'hasPersonalCover'>
  : never;

export type CatalogMediaWrite = WritableMedia<CatalogMedia> & { coverImage?: string };
export type LibraryMediaWrite = WritableMedia<CatalogMedia> &
  ({ coverImage?: string; personalCoverImage?: never } | { coverImage?: never; personalCoverImage: string });
export type CoverChange = { coverAction: 'KEEP' | 'REMOVE'; coverImage?: never } | { coverAction: 'REPLACE'; coverImage: string };
export type CatalogMediaReplacement = WritableMedia<CatalogMedia> & CoverChange;

export interface CatalogQuery {
  readonly page: number;
  readonly size: number;
  readonly title: string;
  readonly mediaType: MediaType | null;
  readonly releaseState: ReleaseState | null;
  readonly genre: MediaGenre | null;
}

export interface CatalogPage {
  readonly works: readonly CatalogMedia[];
  readonly totalCount: number;
}
