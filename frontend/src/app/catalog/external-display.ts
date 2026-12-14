import type {
  ExternalFieldCode,
  ExternalOfferedFields,
  ExternalReference,
  MediaType,
} from '../native/generated/contracts';
import { mediaLabel } from './media-display';

type ExternalProvider = ExternalReference['provider'];

export const providerLabels: Record<ExternalProvider, string> = {
  open_library: 'Open Library',
  tvmaze: 'TVmaze',
  wikidata: 'Wikidata',
};

const providerByType: Record<MediaType, ExternalProvider> = {
  BOOK: 'open_library',
  SERIES: 'tvmaze',
  FILM: 'wikidata',
  ANIME: 'wikidata',
  MANGA: 'wikidata',
  COMICS: 'wikidata',
};

export function discoveryProvider(type: MediaType): ExternalProvider {
  return providerByType[type];
}

export const externalFieldLabels: Record<ExternalFieldCode, string> = {
  title: 'Title',
  release_date: 'Release date',
  end_date: 'End date',
  release_state: 'Status',
  genres: 'Genres',
  author: 'Author',
  edition: 'Edition',
  page_count: 'Pages',
  network: 'Network',
  seasons_count: 'Seasons',
  episodes_count: 'Episodes',
  director: 'Director',
  duration: 'Duration (minutes)',
  saga: 'Saga',
  studio: 'Studio',
  adapted_from: 'Adapted from',
  mangaka: 'Mangaka',
  illustrator: 'Illustrator',
  chapters_count: 'Chapters',
  volume_count: 'Volumes',
  demographic: 'Demographic',
  scenarist: 'Writer',
  colorist: 'Colorist',
  publisher: 'Publisher',
};

export function offeredValues(
  offered: ExternalOfferedFields,
): Partial<Record<ExternalFieldCode, string | number | null>> {
  const { details, ...common } = offered;
  return {
    ...common,
    ...details,
    adapted_from:
      details.media_type === 'ANIME' && details.adapted_from
        ? mediaLabel(details.adapted_from)
        : null,
    demographic:
      details.media_type === 'MANGA' && details.demographic
        ? mediaLabel(details.demographic)
        : null,
    release_state: common.release_state ? mediaLabel(common.release_state) : null,
    genres: [...common.genres].sort().map(mediaLabel).join(', ') || null,
  };
}
