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

export function coverCredit(credit: string, policy: string): string {
  return policy.startsWith('LicenseRef-') ? credit : `${credit} · ${policy}`;
}

export function offersProviderCover(provider: ExternalProvider, type: MediaType): boolean {
  switch (provider) {
    case 'tmdb':
      return type === 'FILM' || type === 'SERIES';
    case 'open_library':
      return type === 'BOOK' || type === 'COMICS';
    case 'my_anime_list':
      return type === 'ANIME' || type === 'MANGA';
    case 'manga_updates':
      return type === 'MANGA';
    case 'tvmaze':
      return type === 'SERIES';
    case 'wikidata':
      return type === 'FILM';
    default:
      return false;
  }
}

export const providerLabels: Record<ExternalProvider, string> = {
  open_library: 'Open Library',
  tvmaze: 'TVmaze',
  wikidata: 'Wikidata',
  bnf: 'BnF',
  manga_updates: 'MangaUpdates',
  metron: 'Metron',
  my_anime_list: 'MyAnimeList',
  tmdb: 'TMDB',
};

export function externalReferenceLabel(reference: ExternalReference, i18n: I18n): string {
  const namespace = reference.namespace;
  const kind =
    namespace === 'edition'
      ? 'source.editionNamespace'
      : namespace === 'item'
        ? 'source.itemNamespace'
        : namespace === 'bnf_record'
          ? 'enrichment.recordNamespace'
          : ['show', 'tmdb_tv', 'metron_series'].includes(namespace)
            ? 'source.showNamespace'
            : 'source.workNamespace';
  return [providerLabels[reference.provider], i18n.t(kind), reference.external_id].join(' · ');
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
  original_title: 'catalog.originalTitle',
  format: 'catalog.format',
  seasons_count: 'catalog.seasons',
  episodes_count: 'catalog.episodes',
  director: 'catalog.director',
  duration: 'catalog.durationMinutes',
  studio: 'catalog.studio',
  source_material: 'catalog.adaptedFrom',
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
    author: details.media_type === 'BOOK' ? details.authors.join(', ') || null : null,
    director: details.media_type === 'FILM' ? details.directors.join(', ') || null : null,
    studio: details.media_type === 'ANIME' ? details.studios.join(', ') || null : null,
    mangaka: details.media_type === 'MANGA' ? details.authors.join(', ') || null : null,
    illustrator:
      details.media_type === 'MANGA' || details.media_type === 'COMICS'
        ? details.illustrators.join(', ') || null
        : null,
    scenarist: details.media_type === 'COMICS' ? details.writers.join(', ') || null : null,
    colorist: details.media_type === 'COMICS' ? details.colorists.join(', ') || null : null,
    format:
      (details.media_type === 'MANGA' || details.media_type === 'COMICS') && details.format
        ? details.format === 'SERIES'
          ? i18n.t('catalog.serialPublicationFormat')
          : mediaLabel(details.format, i18n)
        : null,
    release_date: common.release_date
      ? formatCalendarDate(common.release_date, i18n.language())
      : null,
    end_date: common.end_date ? formatCalendarDate(common.end_date, i18n.language()) : null,
    source_material:
      details.media_type === 'ANIME' && details.source_material
        ? mediaLabel(details.source_material, i18n)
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
