import { formatCalendarDate, formatNumber } from '../i18n/formats';
import type { I18n } from '../i18n/i18n';
import type { MediaType, PartialDate, ReleaseState } from '../native/generated/contracts';
import { mediaLabel, publicationLabel } from './media-display';

export function comparisonValue(
  field: string,
  value: string | number | string[] | PartialDate | null,
  mediaType: MediaType | null,
  i18n: I18n,
): string {
  if (value === null) return '—';
  if (Array.isArray(value)) {
    const values = field === 'genres' ? value.map((name) => mediaLabel(name, i18n)) : value;
    return new Intl.ListFormat(i18n.language()).format(values);
  }
  if (typeof value === 'object') return formatCalendarDate(value, i18n.language());
  if (typeof value === 'number') return formatNumber(value, i18n.language());
  if (field === 'release_state' && mediaType)
    return publicationLabel(i18n, value as ReleaseState, mediaType);
  if (field === 'format' && value === 'SERIES') return i18n.t('catalog.serialPublicationFormat');
  return field === 'format' || field === 'demographic' || field === 'source_material'
    ? mediaLabel(value, i18n)
    : value;
}
