import type { I18n } from '../i18n/i18n';
import { ipcErrorCode } from '../i18n/ipc-error';

type ExternalFeedback = (i18n: I18n) => string;

export function discoveryFeedback(
  error: unknown,
  provider = 'Open Library',
): ExternalFeedback | null {
  switch (ipcErrorCode(error)) {
    case 'external_preview_unavailable':
      return (i18n) => i18n.t('discovery.error.previewUnavailable');
    case 'external_preview_in_use':
      return (i18n) => i18n.t('discovery.error.previewInUse');
    case 'external_network': {
      if (!error || typeof error !== 'object') return null;
      const delay = 'retry_after_ms' in error ? error.retry_after_ms : null;
      const count =
        typeof delay === 'number' && Number.isFinite(delay) && delay > 0
          ? Math.ceil(delay / 1000)
          : null;
      switch ('category' in error ? error.category : null) {
        case 'connection_failed':
          return (i18n) => i18n.t('discovery.error.connection', { provider });
        case 'timed_out':
          return (i18n) => i18n.t('discovery.error.timeout', { provider });
        case 'rate_limited':
          return (i18n) =>
            count === null
              ? i18n.t('discovery.error.rateLimit', { provider })
              : i18n.t('discovery.error.rateLimitDelay', { provider, count });
        case 'busy':
          return (i18n) => i18n.t('discovery.error.busy', { provider });
        case 'invalid_response':
          return (i18n) => i18n.t('discovery.error.invalidResponse', { provider });
        default:
          return (i18n) =>
            count === null
              ? i18n.t('discovery.error.unavailable', { provider })
              : i18n.t('discovery.error.unavailableDelay', { provider, count });
      }
    }
    case 'external_unconfigured':
      return (i18n) => i18n.t('discovery.error.unconfigured', { provider });
    case 'external_not_found':
      return (i18n) =>
        provider === 'Open Library'
          ? i18n.t('discovery.error.bookNotFound')
          : i18n.t('discovery.error.notFound', { provider });
    case 'external_invalid_edition':
      return (i18n) => i18n.t('discovery.error.edition');
    case 'external_rights_unavailable':
      return (i18n) => i18n.t('discovery.error.rights');
    case 'external_reference_conflict':
      return (i18n) => i18n.t('discovery.error.conflict', { provider });
    case 'external_unsupported_type':
      return (i18n) => i18n.t('discovery.error.unsupported');
    case 'stale_context':
      return (i18n) => i18n.t('discovery.error.stale');
    default:
      return null;
  }
}

export function discoveryError(i18n: I18n, error: unknown, provider?: string): string {
  return discoveryFeedback(error, provider)?.(i18n) ?? '';
}
