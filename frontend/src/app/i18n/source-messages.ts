import type { TranslationOf } from './message-types';

export const sourceEn = {
  'source.view': 'View source',
  'source.credit': 'Metadata provided by {credit} · {policy}',
  'source.fields': 'Imported fields',
  'source.modified': 'Edited in Vault',
  'source.modifiedList': 'Modified in Vault · may combine several sources',
  'source.license': 'View license',
  'source.identification': 'Identification reference',
  'source.linkError': 'Could not open the link. Try again.',
  'source.factualPolicy': 'Vault factual metadata policy',
  'source.showNamespace': 'Series',
  'source.itemNamespace': 'Item',
  'source.workNamespace': 'Title',
  'source.editionNamespace': 'Edition',
} as const;

export const sourceFr = {
  'source.view': 'Voir la source',
  'source.credit': 'Métadonnées fournies par {credit} · {policy}',
  'source.fields': 'Champs importés',
  'source.modified': 'Modifié dans Vault',
  'source.modifiedList': 'Modifié dans Vault · peut combiner plusieurs sources',
  'source.license': 'Voir la licence',
  'source.identification': 'Référence d’identification',
  'source.linkError': 'Impossible d’ouvrir le lien. Réessayez.',
  'source.factualPolicy': 'Politique de Vault sur les métadonnées factuelles',
  'source.showNamespace': 'Série',
  'source.itemNamespace': 'Élément',
  'source.workNamespace': 'Œuvre',
  'source.editionNamespace': 'Édition',
} as const satisfies TranslationOf<typeof sourceEn>;
