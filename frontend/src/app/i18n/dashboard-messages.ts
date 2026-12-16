import type { TranslationOf } from './message-types';

export const dashboardEn = {
  'dashboard.browseCatalog': 'Browse catalog',
  'dashboard.browseLibrary': 'Browse library',
  'dashboard.empty': 'Your library is empty',
  'dashboard.firstTitle': 'Add your first title to start building your collection.',
  'dashboard.continue': 'Continue your journey',
  'dashboard.viewAll': 'View all',
  'dashboard.viewInProgress': 'View all titles in progress',
  'dashboard.noneInProgress': 'No titles are in progress yet.',
  'dashboard.collection': 'My collection',
  'dashboard.total': 'Total titles',
  'dashboard.byType': 'By media type',
  'dashboard.error': 'Could not load your dashboard.',
  'dashboard.retry': 'Retry',
  'dashboard.loading': 'Loading your dashboard…',
} as const;

export const dashboardFr = {
  'dashboard.browseCatalog': 'Parcourir le catalogue',
  'dashboard.browseLibrary': 'Parcourir la bibliothèque',
  'dashboard.empty': 'Votre bibliothèque est vide',
  'dashboard.firstTitle': 'Ajoutez votre première œuvre pour commencer votre collection.',
  'dashboard.continue': 'Reprendre votre suivi',
  'dashboard.viewAll': 'Tout afficher',
  'dashboard.viewInProgress': 'Afficher toutes les œuvres en cours',
  'dashboard.noneInProgress': 'Aucune œuvre en cours.',
  'dashboard.collection': 'Ma collection',
  'dashboard.total': 'Nombre total d’œuvres',
  'dashboard.byType': 'Par type de média',
  'dashboard.error': 'Impossible de charger votre tableau de bord.',
  'dashboard.retry': 'Réessayer',
  'dashboard.loading': 'Chargement du tableau de bord…',
} as const satisfies TranslationOf<typeof dashboardEn>;
