import type { I18n } from '../i18n/i18n';
import { formatCalendarDate } from '../i18n/formats';
import type {
  ExternalFieldCode,
  ExternalOfferedFields,
  ExternalReference,
  MediaType,
} from '../native/generated/contracts';
import { mediaLabel, publicationLabel } from './media-display';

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

export const externalFieldLabels = {
  title: 'catalog.title',
  release_date: 'catalog.releaseDate',
  end_date: 'catalog.endDate',
  release_state: 'catalog.status',
  genres: 'catalog.genres',
  author: 'catalog.author',
  edition: 'catalog.edition',
  page_count: 'catalog.pages',
  network: 'catalog.network',
  seasons_count: 'catalog.seasons',
  episodes_count: 'catalog.episodes',
  director: 'catalog.director',
  duration: 'catalog.durationMinutes',
  saga: 'catalog.saga',
  studio: 'catalog.studio',
  adapted_from: 'catalog.adaptedFrom',
  mangaka: 'catalog.mangaka',
  illustrator: 'catalog.illustrator',
  chapters_count: 'catalog.chapters',
  volume_count: 'catalog.volumes',
  demographic: 'catalog.demographic',
  scenarist: 'catalog.scenarist',
  colorist: 'catalog.colorist',
  publisher: 'catalog.publisher',
} as const satisfies Record<ExternalFieldCode, string>;

export function externalFieldLabel(field: ExternalFieldCode, i18n: I18n): string {
  return i18n.t(externalFieldLabels[field]);
}

export function offeredValues(
  offered: ExternalOfferedFields,
  i18n: I18n,
): Partial<Record<ExternalFieldCode, string | number | null>> {
  const { details, ...common } = offered;
  return {
    ...common,
    ...details,
    release_date: common.release_date
      ? formatCalendarDate(common.release_date, i18n.language())
      : null,
    end_date: common.end_date ? formatCalendarDate(common.end_date, i18n.language()) : null,
    adapted_from:
      details.media_type === 'ANIME' && details.adapted_from
        ? mediaLabel(details.adapted_from === 'DRAMA' ? 'sourceTv' : details.adapted_from, i18n)
        : null,
    demographic:
      details.media_type === 'MANGA' && details.demographic
        ? mediaLabel(details.demographic, i18n)
        : null,
    release_state: common.release_state
      ? publicationLabel(i18n, common.release_state, details.media_type)
      : null,
    genres:
      [...common.genres]
        .sort()
        .map((genre) => mediaLabel(genre, i18n))
        .join(', ') || null,
  };
}
