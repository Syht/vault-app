export function discoveryError(error: unknown): string {
  if (!error || typeof error !== 'object' || !('code' in error)) return '';
  switch (error.code) {
    case 'external_network': {
      const delay = 'retry_after_ms' in error ? error.retry_after_ms : null;
      const retry =
        typeof delay === 'number' && delay > 0
          ? ` Try again in ${Math.ceil(delay / 1000)} seconds.`
          : ' Try again shortly.';
      switch ('category' in error ? error.category : null) {
        case 'connection_failed':
          return 'Could not connect to Open Library. Check your connection and try again.';
        case 'timed_out':
          return 'Open Library took too long to respond. Try again.';
        case 'rate_limited':
          return `Open Library has limited requests.${retry}`;
        case 'busy':
          return 'Another Open Library request is in progress. Try again shortly.';
        case 'invalid_response':
          return 'Open Library returned data Vault could not read. Try another result or create the work manually.';
        default:
          return `Open Library is temporarily unavailable.${retry}`;
      }
    }
    case 'external_unconfigured':
      return 'Open Library is unavailable in this build because its public contact is missing.';
    case 'external_not_found':
      return 'Open Library no longer lists this work or edition. Search again or create it manually.';
    case 'external_invalid_edition':
      return 'Enter a valid Open Library edition ID for this work, or preview the work alone.';
    case 'external_rights_unavailable':
      return 'Vault could not verify the reuse terms for this result. Choose another result or create the work manually.';
    case 'external_reference_conflict':
      return 'This Open Library reference and the work details match different catalog entries. Review the catalog or change the work details.';
    case 'external_unsupported_type':
      return 'Open Library search is available for books.';
    case 'stale_context':
      return 'The active profile changed. Start the search again for the current profile.';
    default:
      return '';
  }
}
