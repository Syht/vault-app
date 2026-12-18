import type { TranslationOf } from './message-types';

export const coverEn = {
  'cover.options': 'Personal cover options',
  'cover.personalTitle': 'Personal cover',
  'cover.remove': 'Remove cover',
  'cover.choose': 'Choose cover',
  'cover.change': 'Change cover',
  'cover.chooseFile': 'Choose a file',
  'cover.replace': 'Replace cover',
  'cover.scope': 'Visibility',
  'cover.personal': 'Personal',
  'cover.shared': 'Shared',
  'cover.personalHint': 'Only visible to the active profile.',
  'cover.sharedHint': 'Available to every profile.',
  'cover.providerSharedHint': 'Provider covers retain their attribution in the shared catalog.',
  'cover.undo': 'Undo cover change',
  'cover.providerSuggestion': 'Find a provider cover',
  'cover.providerUnavailable': 'No eligible cover is available.',
  'cover.busy': 'Preparing or saving cover…',
  'cover.error.size': 'Choose a JPEG, PNG or WebP of at most 10 MiB and 20 million pixels.',
  'cover.error.format': 'This file could not be prepared as a JPEG, PNG or WebP cover.',
  'cover.error.change': 'Could not change the cover. The saved cover was preserved.',
} as const;

export const coverFr = {
  'cover.options': 'Options de la couverture personnelle',
  'cover.personalTitle': 'Couverture personnelle',
  'cover.remove': 'Retirer la couverture',
  'cover.choose': 'Choisir une couverture',
  'cover.change': 'Changer la couverture',
  'cover.chooseFile': 'Choisir un fichier',
  'cover.replace': 'Remplacer la couverture',
  'cover.scope': 'Visibilité',
  'cover.personal': 'Personnelle',
  'cover.shared': 'Partagée',
  'cover.personalHint': 'Visible uniquement par le profil actif.',
  'cover.sharedHint': 'Disponible pour tous les profils.',
  'cover.providerSharedHint':
    'Les couvertures des fournisseurs conservent leur attribution dans le catalogue partagé.',
  'cover.undo': 'Annuler la modification de la couverture',
  'cover.providerSuggestion': 'Chercher une couverture chez le fournisseur',
  'cover.providerUnavailable': 'Aucune couverture admissible disponible.',
  'cover.busy': 'Préparation ou enregistrement de la couverture…',
  'cover.error.size':
    'Choisissez un fichier JPEG, PNG ou WebP de 10 Mio et 20 millions de pixels au maximum.',
  'cover.error.format': 'Impossible de préparer ce fichier comme couverture JPEG, PNG ou WebP.',
  'cover.error.change':
    'Impossible de modifier la couverture. La couverture enregistrée a été conservée.',
} as const satisfies TranslationOf<typeof coverEn>;
