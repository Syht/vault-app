import type { TranslationOf } from './message-types';

export const navigationEn = {
  'navigation.switchLight': 'Switch to light theme',
  'navigation.switchDark': 'Switch to dark theme',
  'navigation.open': 'Open navigation',
  'navigation.close': 'Close navigation',
  'navigation.application': 'Application navigation',
  'navigation.yourVault': 'Your Vault',
  'navigation.main': 'Main navigation',
  'navigation.dashboard': 'Dashboard',
  'navigation.collections': 'Collections',
  'navigation.library': 'My library',
  'navigation.catalog': 'Catalog',
  'navigation.activeProfile': 'Active profile',
  'navigation.manageProfile': 'Active profile: {name}. Manage profiles',
  'navigation.working': 'Working…',
} as const;

export const navigationFr = {
  'navigation.switchLight': 'Passer au thème clair',
  'navigation.switchDark': 'Passer au thème sombre',
  'navigation.open': 'Ouvrir la navigation',
  'navigation.close': 'Fermer la navigation',
  'navigation.application': 'Navigation de l’application',
  'navigation.yourVault': 'Votre Vault',
  'navigation.main': 'Navigation principale',
  'navigation.dashboard': 'Tableau de bord',
  'navigation.collections': 'Collections',
  'navigation.library': 'Ma bibliothèque',
  'navigation.catalog': 'Catalogue',
  'navigation.activeProfile': 'Profil actif',
  'navigation.manageProfile': 'Profil actif : {name}. Gérer les profils',
  'navigation.working': 'Opération en cours…',
} as const satisfies TranslationOf<typeof navigationEn>;
