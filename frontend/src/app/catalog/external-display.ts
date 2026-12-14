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
};

const providerByType: Partial<Record<MediaType, ExternalProvider>> = {
  BOOK: 'open_library',
  SERIES: 'tvmaze',
};

export function discoveryProvider(type: MediaType): ExternalProvider | undefined {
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
};

export function offeredValues(
  offered: ExternalOfferedFields,
): Partial<Record<ExternalFieldCode, string | number | null>> {
  const { details, ...common } = offered;
  const specific =
    details.media_type === 'BOOK'
      ? { author: details.author, edition: details.edition, page_count: details.page_count }
      : {
          network: details.network,
          seasons_count: details.seasons_count,
          episodes_count: details.episodes_count,
        };
  return {
    ...common,
    ...specific,
    release_state: common.release_state ? mediaLabel(common.release_state) : null,
    genres: [...common.genres].sort().map(mediaLabel).join(', ') || null,
  };
}
