import type { StaticMessageKey } from '../i18n/messages';
import type { MediaType } from '../native/generated/contracts';

export type Field = {
  key: string;
  label: StaticMessageKey;
  kind?: 'integer' | 'contributors' | 'enum';
  options?: readonly string[];
};

export const fields: Record<MediaType, Field[]> = {
  BOOK: [
    { key: 'authors', label: 'catalog.author', kind: 'contributors' },
    { key: 'edition', label: 'catalog.edition' },
    { key: 'page_count', label: 'catalog.pages', kind: 'integer' },
  ],
  FILM: [
    { key: 'directors', label: 'catalog.director', kind: 'contributors' },
    { key: 'duration', label: 'catalog.durationMinutes', kind: 'integer' },
  ],
  SERIES: [
    { key: 'seasons_count', label: 'catalog.seasons', kind: 'integer' },
    { key: 'episodes_count', label: 'catalog.episodes', kind: 'integer' },
    { key: 'creators', label: 'catalog.creator', kind: 'contributors' },
  ],
  ANIME: [
    { key: 'studios', label: 'catalog.studio', kind: 'contributors' },
    { key: 'seasons_count', label: 'catalog.seasons', kind: 'integer' },
    { key: 'episodes_count', label: 'catalog.episodes', kind: 'integer' },
    {
      key: 'source_material',
      label: 'catalog.adaptedFrom',
      kind: 'enum',
      options: [
        'ORIGINAL',
        'MANGA',
        'LIGHT_NOVEL',
        'NOVEL_OR_SHORT_STORY',
        'VISUAL_NOVEL',
        'VIDEO_GAME',
        'WEBTOON',
        'COMICS',
        'FILM',
        'TV_SERIES',
        'OTHER_SOURCE',
      ],
    },
  ],
  MANGA: [
    { key: 'authors', label: 'catalog.mangaka', kind: 'contributors' },
    { key: 'illustrators', label: 'catalog.illustrator', kind: 'contributors' },
    { key: 'chapters_count', label: 'catalog.chapters', kind: 'integer' },
    { key: 'volume_count', label: 'catalog.volumes', kind: 'integer' },
    {
      key: 'demographic',
      label: 'catalog.demographic',
      kind: 'enum',
      options: ['SHONEN', 'SEINEN', 'SHOJO', 'JOSEI', 'KODOMO'],
    },
  ],
  COMICS: [
    { key: 'writers', label: 'catalog.scenarist', kind: 'contributors' },
    { key: 'volume_count', label: 'catalog.volumes', kind: 'integer' },
    { key: 'illustrators', label: 'catalog.illustrator', kind: 'contributors' },
    { key: 'colorists', label: 'catalog.colorist', kind: 'contributors' },
    { key: 'publisher', label: 'catalog.publisher' },
  ],
};
