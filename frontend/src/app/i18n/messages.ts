import { catalogEn, catalogFr } from './catalog-messages';
import { coverEn, coverFr } from './cover-messages';
import { dashboardEn, dashboardFr } from './dashboard-messages';
import { discoveryEn, discoveryFr } from './discovery-messages';
import { enrichmentEn, enrichmentFr } from './enrichment-messages';
import type { Message } from './message-types';
import { navigationEn, navigationFr } from './navigation-messages';
import { portabilityEn, portabilityFr } from './portability-messages';
import { profileEn, profileFr } from './profile-messages';
import { settingsEn, settingsFr } from './settings-messages';
import { sourceEn, sourceFr } from './source-messages';
import { trackingEn, trackingFr } from './tracking-messages';

const en = {
  ...catalogEn,
  ...coverEn,
  ...dashboardEn,
  ...discoveryEn,
  ...enrichmentEn,
  ...navigationEn,
  ...portabilityEn,
  ...profileEn,
  ...settingsEn,
  ...sourceEn,
  ...trackingEn,
} as const;
const fr = {
  ...catalogFr,
  ...coverFr,
  ...dashboardFr,
  ...discoveryFr,
  ...enrichmentFr,
  ...navigationFr,
  ...portabilityFr,
  ...profileFr,
  ...settingsFr,
  ...sourceFr,
  ...trackingFr,
} as const;

export const messages = { en, fr } as const;

export type MessageKey = keyof typeof en;
export type EnglishMessage<Key extends MessageKey> = (typeof en)[Key];

export type StaticMessageKey = {
  [Key in MessageKey]: EnglishMessage<Key> extends string
    ? EnglishMessage<Key> extends `${string}{${string}}${string}`
      ? never
      : Key
    : never;
}[MessageKey];

export function renderMessage(
  message: Message,
  parameters: Readonly<Record<string, string | number>> | undefined,
  pluralRules: Intl.PluralRules,
  numberFormat: Intl.NumberFormat,
): string {
  const count = parameters?.['count'];
  let template: string;
  if (typeof message === 'string') {
    template = message;
  } else {
    template =
      typeof count === 'number' && pluralRules.select(count) === 'one'
        ? message.one
        : message.other;
  }
  return template.replace(/\{([a-zA-Z][a-zA-Z0-9]*)\}/g, (placeholder, key: string) => {
    const value = parameters?.[key];
    if (typeof value === 'number') return numberFormat.format(value);
    return value ?? placeholder;
  });
}
