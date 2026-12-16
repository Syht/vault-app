import type { TranslationOf } from './message-types';

export const coverEn = {
  'cover.options': 'Personal cover options',
  'cover.personalTitle': 'Personal cover',
  'cover.remove': 'Remove cover',
  'cover.choose': 'Choose cover',
  'cover.replace': 'Replace cover',
  'cover.scope': 'Cover type',
  'cover.personal': 'Personal',
  'cover.shared': 'Shared',
  'cover.personalHint': 'Only visible to the active profile.',
  'cover.sharedHint': 'Available to every profile.',
  'cover.undo': 'Undo cover change',
  'cover.busy': 'Preparing or saving cover…',
  'cover.error.size': 'Choose a JPEG or PNG of at most 10 MiB and 20 million pixels.',
  'cover.error.format': 'This file could not be prepared as a JPEG or PNG cover.',
  'cover.error.change': 'Could not change the cover. The saved cover was preserved.',
} as const;

export const coverFr = {
  'cover.options': 'Options de la couverture personnelle',
  'cover.personalTitle': 'Couverture personnelle',
  'cover.remove': 'Retirer la couverture',
  'cover.choose': 'Choisir une couverture',
  'cover.replace': 'Remplacer la couverture',
  'cover.scope': 'Type de couverture',
  'cover.personal': 'Personnelle',
  'cover.shared': 'Partagée',
  'cover.personalHint': 'Visible uniquement par le profil actif.',
  'cover.sharedHint': 'Disponible pour tous les profils.',
  'cover.undo': 'Annuler la modification de la couverture',
  'cover.busy': 'Préparation ou enregistrement de la couverture…',
  'cover.error.size':
    'Choisissez un fichier JPEG ou PNG de 10 Mio et 20 millions de pixels au maximum.',
  'cover.error.format': 'Impossible de préparer ce fichier comme couverture JPEG ou PNG.',
  'cover.error.change':
    'Impossible de modifier la couverture. La couverture enregistrée a été conservée.',
} as const satisfies TranslationOf<typeof coverEn>;
