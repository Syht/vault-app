import { CatalogMedia } from './catalog.model';

export const MEDIA_TYPE_LABELS: Record<CatalogMedia['mediaType'], string> = {
  anime: 'Anime',
  book: 'Book',
  comics: 'Comics',
  film: 'Movie',
  manga: 'Manga',
  series: 'Series',
};

export function mediaLabel(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/(^|\s)\S/g, initial => initial.toUpperCase());
}
