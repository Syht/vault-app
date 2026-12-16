import type { TranslationOf } from './message-types';

export const settingsEn = {
  'settings.title': 'Settings',
  'settings.general': 'General',
  'settings.language': 'Interface language',
  'settings.close': 'Close settings',
} as const;

export const settingsFr = {
  'settings.title': 'Paramètres',
  'settings.general': 'Général',
  'settings.language': 'Langue de l’interface',
  'settings.close': 'Fermer les paramètres',
} as const satisfies TranslationOf<typeof settingsEn>;
