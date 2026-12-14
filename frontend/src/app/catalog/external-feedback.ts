export function discoveryError(error: unknown, provider = 'Open Library'): string {
  if (!error || typeof error !== 'object' || !('code' in error)) return '';
  switch (error.code) {
    case 'external_preview_unavailable':
      return 'This preview is no longer available. Refresh it to continue. Your edits have been kept.';
    case 'external_preview_in_use':
      return 'This preview is already being confirmed. Try again shortly.';
    case 'external_network': {
      const delay = 'retry_after_ms' in error ? error.retry_after_ms : null;
      const retry =
        typeof delay === 'number' && delay > 0
          ? ` Try again in ${Math.ceil(delay / 1000)} seconds.`
          : ' Try again shortly.';
      switch ('category' in error ? error.category : null) {
        case 'connection_failed':
          return `Could not connect to ${provider}. Check your connection and try again.`;
        case 'timed_out':
          return `${provider} took too long to respond. Try again.`;
        case 'rate_limited':
          return `${provider} has limited requests.${retry}`;
        case 'busy':
          return `Another ${provider} request is in progress. Try again shortly.`;
        case 'invalid_response':
          return `${provider} returned data Vault could not read. Try another result or create the work manually.`;
        default:
          return `${provider} is temporarily unavailable.${retry}`;
      }
    }
    case 'external_unconfigured':
      return `${provider} is unavailable in this build because its public contact is missing.`;
    case 'external_not_found':
      return provider === 'Open Library'
        ? 'Open Library no longer lists this work or edition. Search again or create it manually.'
        : `${provider} no longer lists this series. Search again or create it manually.`;
    case 'external_invalid_edition':
      return 'Enter a valid Open Library edition ID for this work, or preview the work alone.';
    case 'external_rights_unavailable':
      return 'Vault could not verify the reuse terms for this result. Choose another result or create the work manually.';
    case 'external_reference_conflict':
      return `This ${provider} reference and the work details match different catalog entries. Review the catalog or change the work details.`;
    case 'external_unsupported_type':
      return 'Online search is available for books and series.';
    case 'stale_context':
      return 'The active profile changed. Start the search again for the current profile.';
    default:
      return '';
  }
}
