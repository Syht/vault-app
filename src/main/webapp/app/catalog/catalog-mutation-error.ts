import { HttpErrorResponse } from '@angular/common/http';

export function catalogMutationError(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) {
    return fallback;
  }
  const problem: unknown = error.error;
  const message = typeof problem === 'object' && problem !== null && 'message' in problem ? problem.message : null;
  switch (message) {
    case 'error.catalog.duplicate':
      return 'A work with this title, media type and release date already exists.';
    case 'error.catalog.referenced':
      return 'This work cannot be deleted while a personal library contains it.';
    case 'error.catalog.invalid':
      return 'Some work details are invalid. Review the fields and try again.';
    default:
      if (error.status === 400) {
        return 'Some work details are invalid. Review the fields and try again.';
      }
      if (error.status === 404) {
        return 'This work is no longer available.';
      }
      return fallback;
  }
}
