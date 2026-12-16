import { formatNumber } from '../i18n/formats';
import type { I18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/messages';
import type { ConsumptionStatus, MediaType, TrackingProgress } from '../native/generated/contracts';

export const consumptionStatuses: readonly ConsumptionStatus[] = [
  'TO_CONSUME',
  'IN_PROGRESS',
  'FINISHED',
  'DROPPED',
];

const consumptionKeys = {
  TO_CONSUME: 'tracking.planned',
  IN_PROGRESS: 'tracking.inProgress',
  FINISHED: 'tracking.completed',
  DROPPED: 'tracking.dropped',
} as const satisfies Record<ConsumptionStatus, MessageKey>;

export function consumptionLabel(i18n: I18n, status: ConsumptionStatus, type?: MediaType): string {
  if (status === 'TO_CONSUME' && type) {
    const reading = type === 'BOOK' || type === 'MANGA' || type === 'COMICS';
    return i18n.t(reading ? 'tracking.planToRead' : 'tracking.planToWatch');
  }
  return i18n.t(consumptionKeys[status]);
}

export function progressLabel(i18n: I18n, progress: TrackingProgress): string {
  switch (progress.kind) {
    case 'page':
      return i18n.t('tracking.position.page', { count: progress.page });
    case 'volume':
      return i18n.t('tracking.position.volume', { count: progress.volume });
    case 'chapter':
      return i18n.t('tracking.position.chapter', { count: progress.chapter });
    case 'episode':
      return i18n.t('tracking.position.episode', {
        season: formatNumber(progress.season, i18n.language()),
        episode: formatNumber(progress.episode, i18n.language()),
      });
  }
}
