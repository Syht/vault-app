import type { TranslationOf } from './message-types';

export const discoveryEn = {
  'discovery.addTitle': 'Add a title',
  'discovery.createTitle': 'Create a title',
  'discovery.cancel': 'Cancel',
  'discovery.mediaType': 'Media type',
  'discovery.title': 'Title',
  'discovery.query': 'Search by title…',
  'discovery.length': 'Enter up to {count} characters to search.',
  'discovery.searchOnline': 'Search online',
  'discovery.via': 'via {provider}',
  'discovery.createManually': 'Create manually',
  'discovery.localCatalog': 'Local catalog',
  'discovery.resultCount': { one: '{count} result', other: '{count} results' },
  'discovery.inLibrary': 'In my library',
  'discovery.inCatalog': 'In catalog',
  'discovery.addNamed': 'Add {title} to my library',
  'discovery.adding': 'Adding…',
  'discovery.noLocal': 'No results found in the local catalog.',
  'discovery.localError': 'Could not search the local catalog. Change the title to try again.',
  'discovery.searchingLocal': 'Searching the local catalog…',
  'discovery.externalResults': '{provider} results',
  'discovery.searchingExternal': 'Searching {provider}…',
  'discovery.noYearMatch': 'No results match the selected year.',
  'discovery.previousResults': 'Previous results are still available.',
  'discovery.filters': 'Filter results',
  'discovery.publicationYear': 'Publication year',
  'discovery.allYears': 'All years',
  'discovery.loadMore': 'Load more results',
  'discovery.titleLanguageFallback': 'Title in another language',
  'discovery.partial': 'Some results could not be retrieved. Try refining your search.',
  'discovery.previewTitle': 'Preview {title}',
  'discovery.edition': 'Edition (optional)',
  'discovery.titleOnly': 'Title only',
  'discovery.otherEdition': 'Enter another edition ID',
  'discovery.editionId': 'Open Library edition ID (optional)',
  'discovery.loadingPreview': 'Loading the preview…',
  'discovery.close': 'Close',
  'discovery.preview': 'Preview title',
  'discovery.noExternal': 'No results found in {provider}.',
  'discovery.error.search': 'Could not search {provider}. Try again.',
  'discovery.error.preview': 'Could not preview this title. Try again.',
  'discovery.error.add': 'Could not add this title. Try again.',
  'discovery.error.previewUnavailable':
    'This preview is no longer available. Refresh it to continue. Your edits have been kept.',
  'discovery.error.previewInUse': 'This preview is already being confirmed. Try again shortly.',
  'discovery.error.connection':
    'Could not connect to {provider}. Check your connection and try again.',
  'discovery.error.timeout': '{provider} took too long to respond. Try again.',
  'discovery.error.rateLimit': '{provider} has limited requests. Try again shortly.',
  'discovery.error.rateLimitDelay': {
    one: '{provider} has limited requests. Try again in {count} second.',
    other: '{provider} has limited requests. Try again in {count} seconds.',
  },
  'discovery.error.busy': 'Another {provider} request is in progress. Try again shortly.',
  'discovery.error.invalidResponse':
    '{provider} returned data Vault could not read. Try another result or create the title manually.',
  'discovery.error.unavailable': '{provider} is temporarily unavailable. Try again shortly.',
  'discovery.error.unavailableDelay': {
    one: '{provider} is temporarily unavailable. Try again in {count} second.',
    other: '{provider} is temporarily unavailable. Try again in {count} seconds.',
  },
  'discovery.error.unconfigured':
    '{provider} is unavailable in this build because its public contact is missing.',
  'discovery.error.bookNotFound':
    'Open Library no longer lists this title or edition. Search again or create it manually.',
  'discovery.error.notFound':
    '{provider} no longer lists this title. Search again or create it manually.',
  'discovery.error.edition':
    'Enter a valid Open Library edition ID for this title, or preview the title alone.',
  'discovery.error.rights':
    'Vault could not verify the reuse terms for this result. Choose another result or create the title manually.',
  'discovery.error.conflict':
    'This {provider} reference and the title details match different catalog entries. Review the catalog or change the title details.',
  'discovery.error.unsupported': 'Online search is unavailable for this media type.',
  'discovery.error.stale':
    'The active profile changed. Start the search again for the current profile.',
} as const;

export const discoveryFr = {
  'discovery.addTitle': 'Ajouter une œuvre',
  'discovery.createTitle': 'Créer une œuvre',
  'discovery.cancel': 'Annuler',
  'discovery.mediaType': 'Type de média',
  'discovery.title': 'Titre',
  'discovery.query': 'Rechercher par titre…',
  'discovery.length': 'Saisissez jusqu’à {count} caractères pour lancer la recherche.',
  'discovery.searchOnline': 'Rechercher en ligne',
  'discovery.via': 'via {provider}',
  'discovery.createManually': 'Créer manuellement',
  'discovery.localCatalog': 'Catalogue local',
  'discovery.resultCount': { one: '{count} résultat', other: '{count} résultats' },
  'discovery.inLibrary': 'Dans ma bibliothèque',
  'discovery.inCatalog': 'Dans le catalogue',
  'discovery.addNamed': 'Ajouter {title} à ma bibliothèque',
  'discovery.adding': 'Ajout en cours…',
  'discovery.noLocal': 'Aucun résultat dans le catalogue local.',
  'discovery.localError':
    'Impossible d’effectuer la recherche dans le catalogue local. Modifiez le titre et réessayez.',
  'discovery.searchingLocal': 'Recherche dans le catalogue local…',
  'discovery.externalResults': 'Résultats — {provider}',
  'discovery.searchingExternal': 'Recherche dans {provider}…',
  'discovery.noYearMatch': 'Aucun résultat pour l’année sélectionnée.',
  'discovery.previousResults': 'Les résultats précédents restent disponibles.',
  'discovery.filters': 'Filtrer les résultats',
  'discovery.publicationYear': 'Année de publication',
  'discovery.allYears': 'Toutes les années',
  'discovery.loadMore': 'Afficher plus de résultats',
  'discovery.titleLanguageFallback': 'Titre dans une autre langue',
  'discovery.partial': 'Certains résultats n’ont pas pu être récupérés. Affinez votre recherche.',
  'discovery.previewTitle': 'Prévisualiser {title}',
  'discovery.edition': 'Édition (facultative)',
  'discovery.titleOnly': 'Œuvre seule',
  'discovery.otherEdition': 'Saisir un autre identifiant d’édition',
  'discovery.editionId': 'Identifiant d’édition Open Library (facultatif)',
  'discovery.loadingPreview': 'Chargement de l’aperçu…',
  'discovery.close': 'Fermer',
  'discovery.preview': 'Prévisualiser l’œuvre',
  'discovery.noExternal': 'Aucun résultat dans {provider}.',
  'discovery.error.search': 'Impossible d’effectuer la recherche dans {provider}. Réessayez.',
  'discovery.error.preview': 'Impossible de prévisualiser cette œuvre. Réessayez.',
  'discovery.error.add': 'Impossible d’ajouter cette œuvre. Réessayez.',
  'discovery.error.previewUnavailable':
    'Cet aperçu n’est plus disponible. Actualisez-le pour continuer. Vos modifications ont été conservées.',
  'discovery.error.previewInUse':
    'La confirmation de cet aperçu est déjà en cours. Réessayez dans un instant.',
  'discovery.error.connection':
    'Impossible de se connecter à {provider}. Vérifiez votre connexion et réessayez.',
  'discovery.error.timeout': '{provider} a mis trop de temps à répondre. Réessayez.',
  'discovery.error.rateLimit':
    '{provider} limite le nombre de requêtes. Réessayez dans un instant.',
  'discovery.error.rateLimitDelay': {
    one: '{provider} limite le nombre de requêtes. Réessayez dans {count} seconde.',
    other: '{provider} limite le nombre de requêtes. Réessayez dans {count} secondes.',
  },
  'discovery.error.busy':
    'Une autre requête vers {provider} est en cours. Réessayez dans un instant.',
  'discovery.error.invalidResponse':
    'Vault n’a pas pu lire les données renvoyées par {provider}. Choisissez un autre résultat ou créez l’œuvre manuellement.',
  'discovery.error.unavailable':
    '{provider} est temporairement indisponible. Réessayez dans un instant.',
  'discovery.error.unavailableDelay': {
    one: '{provider} est temporairement indisponible. Réessayez dans {count} seconde.',
    other: '{provider} est temporairement indisponible. Réessayez dans {count} secondes.',
  },
  'discovery.error.unconfigured':
    '{provider} est indisponible dans cette version de Vault, car son contact public est manquant.',
  'discovery.error.bookNotFound':
    'Open Library ne répertorie plus cette œuvre ou édition. Relancez la recherche ou créez l’œuvre manuellement.',
  'discovery.error.notFound':
    '{provider} ne répertorie plus cette œuvre. Relancez la recherche ou créez l’œuvre manuellement.',
  'discovery.error.edition':
    'Saisissez un identifiant d’édition Open Library valide pour cette œuvre, ou prévisualisez l’œuvre seule.',
  'discovery.error.rights':
    'Vault n’a pas pu vérifier les conditions de réutilisation de ce résultat. Choisissez un autre résultat ou créez l’œuvre manuellement.',
  'discovery.error.conflict':
    'La référence {provider} et la fiche correspondent à des œuvres différentes dans le catalogue. Consultez le catalogue ou modifiez la fiche.',
  'discovery.error.unsupported': 'La recherche en ligne est indisponible pour ce type de média.',
  'discovery.error.stale': 'Le profil actif a changé. Relancez la recherche pour le profil actuel.',
} as const satisfies TranslationOf<typeof discoveryEn>;
