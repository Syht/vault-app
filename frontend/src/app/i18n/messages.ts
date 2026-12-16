import type { Message } from './message-types';
import { navigationEn, navigationFr } from './navigation-messages';
import { profileEn, profileFr } from './profile-messages';
import { settingsEn, settingsFr } from './settings-messages';

const en = { ...navigationEn, ...profileEn, ...settingsEn } as const;
const fr = { ...navigationFr, ...profileFr, ...settingsFr } as const;

export const messages = { en, fr } as const;

export type MessageKey = keyof typeof en;
export type EnglishMessage<Key extends MessageKey> = (typeof en)[Key];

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
