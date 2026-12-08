import { ParamMap } from '@angular/router';

import { MEDIA_TYPES } from 'app/config/media-types';
import { CatalogQuery, MEDIA_GENRES, RELEASE_STATES } from './catalog.model';

const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_OFFSET = 2_147_483_647;

export function readCatalogQuery(params: ParamMap): CatalogQuery {
  return {
    ...readBrowseQuery(params),
    releaseState: RELEASE_STATES.find(state => state === params.get('releaseState')) ?? null,
    genre: MEDIA_GENRES.find(genre => genre === params.get('genre')) ?? null,
  };
}

export function readBrowseQuery(params: ParamMap): Pick<CatalogQuery, 'page' | 'size' | 'title' | 'mediaType'> {
  const requestedSize = nonNegativeInteger(params.get('size'));
  const size = requestedSize != null && requestedSize >= 1 && requestedSize <= 100 ? requestedSize : DEFAULT_PAGE_SIZE;
  const requestedPage = nonNegativeInteger(params.get('page'));
  const page = requestedPage != null && requestedPage <= Math.floor(MAX_PAGE_OFFSET / size) ? requestedPage : 0;

  return {
    page,
    size,
    title: params.get('title')?.trim() ?? '',
    mediaType: MEDIA_TYPES.find(media => media.value === params.get('mediaType'))?.value ?? null,
  };
}

export function catalogQueryParams(query: CatalogQuery): Record<string, string | number | null> {
  return {
    ...browseQueryParams(query),
    releaseState: query.releaseState,
    genre: query.genre,
  };
}

export function browseQueryParams(query: ReturnType<typeof readBrowseQuery>): Record<string, string | number | null> {
  return {
    title: query.title || null,
    mediaType: query.mediaType,
    page: query.page || null,
    size: query.size === DEFAULT_PAGE_SIZE ? null : query.size,
  };
}

export function sameCatalogQuery(previous: CatalogQuery, current: CatalogQuery): boolean {
  return sameBrowseQuery(previous, current) && previous.releaseState === current.releaseState && previous.genre === current.genre;
}

export function sameBrowseQuery(previous: ReturnType<typeof readBrowseQuery>, current: ReturnType<typeof readBrowseQuery>): boolean {
  return (
    previous.page === current.page &&
    previous.size === current.size &&
    previous.title === current.title &&
    previous.mediaType === current.mediaType
  );
}

export function canRequestCatalogPage(page: number, size: number): boolean {
  return page >= 0 && page <= Math.floor(MAX_PAGE_OFFSET / size);
}

function nonNegativeInteger(value: string | null): number | null {
  return value != null && /^\d+$/.test(value) ? Number(value) : null;
}
