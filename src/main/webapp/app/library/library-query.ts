import { ParamMap } from '@angular/router';

import { browseQueryParams, readBrowseQuery, sameBrowseQuery } from 'app/catalog/catalog-query';
import { LibraryQuery, PROGRESS_STATES } from './library.model';

export function readLibraryQuery(params: ParamMap): LibraryQuery {
  return {
    ...readBrowseQuery(params),
    progressState: PROGRESS_STATES.find(state => state === params.get('progressState')) ?? null,
  };
}

export function libraryQueryParams(query: LibraryQuery): Record<string, string | number | null> {
  return { ...browseQueryParams(query), progressState: query.progressState };
}

export function sameLibraryQuery(previous: LibraryQuery, current: LibraryQuery): boolean {
  return sameBrowseQuery(previous, current) && previous.progressState === current.progressState;
}
