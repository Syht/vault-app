import type { MediaDetails } from '../native/generated/contracts';

export const MAX_TITLE_CHARACTERS = 255;

export function mediaLabel(value: string): string {
  if (value === 'SCI-FI') return 'Sci-Fi';
  return value
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/(^|[ -])[a-z]/g, (start) => start.toUpperCase());
}

export function primaryMetadata(details: MediaDetails): string | null {
  switch (details.media_type) {
    case 'BOOK':
      return details.author;
    case 'FILM':
      return details.director ? `Directed by ${details.director}` : null;
    case 'SERIES':
      return details.showrunner;
    case 'ANIME':
      return details.studio;
    case 'MANGA':
      return details.mangaka;
    case 'COMICS':
      return details.scenarist;
  }
}
