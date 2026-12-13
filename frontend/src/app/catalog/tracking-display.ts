import type { ConsumptionStatus, TrackingProgress } from '../native/generated/contracts';

export const consumptionStatuses: readonly ConsumptionStatus[] = [
  'TO_CONSUME',
  'IN_PROGRESS',
  'FINISHED',
  'DROPPED',
];

export const consumptionLabels: Record<ConsumptionStatus, string> = {
  TO_CONSUME: 'To consume',
  IN_PROGRESS: 'In progress',
  FINISHED: 'Finished',
  DROPPED: 'Dropped',
};

export function progressLabel(progress: TrackingProgress): string {
  switch (progress.kind) {
    case 'page':
      return `Page ${progress.page}`;
    case 'volume':
      return `Volume ${progress.volume}`;
    case 'chapter':
      return `Chapter ${progress.chapter}`;
    case 'episode':
      return `Season ${progress.season} · Episode ${progress.episode}`;
  }
}

export function personalRating(halfPoints: number): string {
  return `${Math.floor(halfPoints / 2)}.${halfPoints % 2 ? '5' : '0'}`;
}

export function sharedRating(hundredths: number): string {
  return `${Math.floor(hundredths / 100)}.${String(hundredths % 100).padStart(2, '0')}`;
}
