import type { IpcError } from '../native/generated/contracts';
import type { I18n } from '../i18n/i18n';
import { catalogEn } from '../i18n/catalog-messages';
import type {
  ComicsFormat,
  MangaFormat,
  MediaDetails,
  MediaType,
  ReleaseState,
} from '../native/generated/contracts';

export const MAX_TITLE_CHARACTERS = 255;

type MediaLabelKey = Extract<keyof typeof catalogEn, `media.${string}`>;

export function mediaLabel(value: string, i18n: I18n): string {
  const key = `media.${value}` as MediaLabelKey;
  return Object.hasOwn(catalogEn, key) ? i18n.t(key) : value;
}

export function publicationLabel(
  i18n: I18n,
  state: ReleaseState,
  type?: MediaType | null,
  format?: ComicsFormat | MangaFormat | null,
): string {
  if (state === 'COMPLETE') {
    if (type === 'BOOK' || format === 'ONE_SHOT' || format === 'STANDALONE_ALBUM')
      return i18n.t('media.published');
    if (type === 'FILM') return i18n.t('media.released');
    if (type === 'SERIES') return i18n.t('media.seriesEnded');
    if (type === 'ANIME') return i18n.t('media.ended');
  }
  if (state === 'ONGOING' && (type === 'SERIES' || type === 'ANIME')) return i18n.t('media.airing');
  if (state === 'UPCOMING' && (type === 'BOOK' || type === 'MANGA' || type === 'COMICS'))
    return i18n.t('media.forthcoming');
  if (state === 'CANCELED' && type === 'SERIES') return i18n.t('media.seriesCanceled');
  return mediaLabel(state, i18n);
}

export function publicationField(i18n: I18n, type?: MediaType | null): string {
  if (type === 'SERIES' || type === 'ANIME') return i18n.t('media.airingStatus');
  if (type === 'FILM') return i18n.t('media.releaseStatus');
  return i18n.t('catalog.publicationStatus');
}

export function releaseDateLabel(i18n: I18n, type: MediaType): string {
  if (type === 'SERIES' || type === 'ANIME') return i18n.t('media.firstAired');
  if (type === 'FILM') return i18n.t('catalog.releaseDate');
  return i18n.t('media.publishedDate');
}

export function primaryMetadata(details: MediaDetails, i18n: I18n): string | null {
  switch (details.media_type) {
    case 'BOOK':
      return details.authors.join(', ') || null;
    case 'FILM':
      return details.directors.length
        ? i18n.t('catalog.directed', { name: details.directors.join(', ') })
        : null;
    case 'SERIES':
      return details.creators.join(', ') || null;
    case 'ANIME':
      return details.studios.join(', ') || null;
    case 'MANGA':
      return details.authors.join(', ') || null;
    case 'COMICS':
      return details.writers.join(', ') || null;
  }
}

export function publicationFormatLabel(format: MangaFormat | ComicsFormat, i18n: I18n): string {
  return format === 'SERIES' ? i18n.t('catalog.serialPublicationFormat') : mediaLabel(format, i18n);
}

export type CatalogFeedbackKey =
  | 'catalog.existingWorkConfirmedInTheSharedCatalog'
  | 'catalog.workCreatedAndAddedToYourLibrary'
  | 'catalog.existingWorkAddedToYourLibrary'
  | 'catalog.thisWorkIsAlreadyInYourLibrary'
  | 'catalog.workRemovedFromYourLibrary';

export function addedMessage(outcome: unknown): CatalogFeedbackKey | '' {
  switch (outcome) {
    case 'created':
      return 'catalog.workCreatedAndAddedToYourLibrary';
    case 'reused':
      return 'catalog.existingWorkAddedToYourLibrary';
    case 'already_present':
      return 'catalog.thisWorkIsAlreadyInYourLibrary';
    default:
      return '';
  }
}

// The worker commits before delivering its reply. A closed reply channel can
// also report stale_context, so only known refusals are safe to classify here.
export function unconfirmedWorkWrite(code: IpcError['code'] | null): boolean {
  return (
    !code ||
    ![
      'busy',
      'invalid_request',
      'invalid_field',
      'missing_media',
      'media_referenced',
      'review_required',
      'review_expired',
      'cover_token_unavailable',
      'cover_changed',
      'immutable_type',
    ].includes(code)
  );
}

export function catalogErrorKey(code: IpcError['code'] | null) {
  switch (code) {
    case 'media_referenced':
      return 'catalog.thisWorkCannotBeDeletedWhileReferencedByALibrary';
    case 'stale_context':
      return 'catalog.theActiveProfileChangedOpenTheWorkAgainToContinue';
    case 'review_required':
    case 'review_expired':
      return 'catalog.decisionUnavailable';
    case 'busy':
      return 'catalog.vaultIsBusyPleaseTryAgain';
    case 'missing_media':
      return 'catalog.thisWorkIsNoLongerAvailable';
    case 'invalid_field':
      return 'catalog.checkTheWorkInformationAndTryAgain';
    case 'cover_token_unavailable':
      return 'catalog.theCoverSelectionExpiredChooseTheImageAgainAndRetry';
    default:
      return 'catalog.couldNotCompleteTheRequestPleaseTryAgain';
  }
}
