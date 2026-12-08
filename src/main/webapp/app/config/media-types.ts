import { IconName } from '@fortawesome/fontawesome-svg-core';

export const MEDIA_TYPES = [
  { value: 'ANIME', label: 'Anime', icon: 'circle-play' },
  { value: 'MANGA', label: 'Manga', icon: 'book-open' },
  { value: 'BOOK', label: 'Books', icon: 'book' },
  { value: 'COMICS', label: 'Comics', icon: 'images' },
  { value: 'FILM', label: 'Movies', icon: 'film' },
  { value: 'SERIES', label: 'Series', icon: 'tv' },
] as const satisfies readonly { value: string; label: string; icon: IconName }[];

export type MediaType = (typeof MEDIA_TYPES)[number]['value'];
