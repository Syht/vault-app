import type { TranslationOf } from './message-types';

export const settingsEn = {
  'settings.title': 'Settings',
  'settings.general': 'General',
  'settings.language': 'Interface language',
  'settings.languageShared': 'Applies to all profiles.',
  'settings.languageSelection': 'Interface language: {name}',
  'settings.close': 'Close settings',
  'settings.return': 'Back to Vault',
  'settings.categories': 'Settings categories',
  'settings.back': 'Back to categories',
} as const;

export const settingsFr = {
  'settings.title': 'Paramètres',
  'settings.general': 'Général',
  'settings.language': 'Langue de l’interface',
  'settings.languageShared': 'Commune à tous les profils.',
  'settings.languageSelection': 'Langue de l’interface : {name}',
  'settings.close': 'Fermer les paramètres',
  'settings.return': 'Retour à Vault',
  'settings.categories': 'Catégories des paramètres',
  'settings.back': 'Retour aux catégories',
} as const satisfies TranslationOf<typeof settingsEn>;
