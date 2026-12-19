# L8.1 — Conception approuvée du socle de données

Conception approuvée pour [L8.1 (#82)](https://github.com/Syht/vault-app/issues/82). L8.1 prépare la persistance des sagas, commentaires, collections et préférences de tri. Les commandes et interfaces fonctionnelles arrivent en L8.2, L8.3 et Lot 9. L'enrichissement, l'import CSV et la synchronisation sont hors périmètre.

## État du jalon 0.1.0

- SQLite utilise un schéma initial STRICT, actuellement en version 9, contrôlé par version et empreinte déterministe. Une incompatibilité laisse la base en place et déclenche le parcours de récupération. Le catalogue est partagé et chaque couple profil–œuvre possède au plus une entrée de bibliothèque. Le retrait de cette entrée supprime déjà sa couverture personnelle. Une œuvre suivie reste protégée par la clé étrangère restrictive.
- Dans Rust, `MediaDetails::Book.series` est une série littéraire et `MediaDetails::Comics.cycle` un cycle d'album autonome. Les deux utilisent `media.series`. `MediaDetails::Film.saga` utilise `media.saga`. `SERIES` peut aussi désigner un type audiovisuel ou un format de publication. Les champs textuels existants sont des métadonnées propres au média. La saga de film peut notamment provenir de TMDB ou de Wikidata, avec attribution de champ séparée.
- Les sauvegardes manuelles, quotidiennes et de sécurité et les exports partagent le format logique `.vault` v1. Le JSON strict contient profils, œuvres avec sources et attributions, suivis et descripteurs de couvertures. Les JPEG sont stockés séparément dans l'archive. Les préférences d'installation et les identifiants fournisseurs sont hors archive. L'import vérifie l'archive en staging privé et remplace les données fonctionnelles en transaction, avec sauvegarde de sécurité lorsque nécessaire. La récupération au démarrage importe vers une nouvelle base et publie sa sélection après vérification.

## Modèle approuvé

```mermaid
erDiagram
    PROFILE ||--o{ LIBRARY_ENTRY : owns
    MEDIA ||--o{ LIBRARY_ENTRY : tracks
    SAGA ||--o{ SAGA_MEMBER : orders
    MEDIA ||--o{ SAGA_MEMBER : joins
    PROFILE ||--o{ PERSONAL_COLLECTION : owns
    PERSONAL_COLLECTION ||--o{ COLLECTION_MEMBER : contains
    LIBRARY_ENTRY ||--o{ COLLECTION_MEMBER : joins
    PROFILE ||--o{ PROFILE_SORT_CRITERION : configures
```

| Persistance | Clés et invariants |
| --- | --- |
| `saga` | UUID stable et nom non vide. Le nom est un libellé et peut être homonyme. La persistance valide une longueur maximale de 255 scalaires Unicode. |
| `saga_member` | PK `(saga_id, media_id)`, deux FK avec cascade, position entière positive unique par saga. Un même titre peut appartenir à plusieurs sagas. Index inverse sur `(media_id, saga_id)`. |
| `library_entry.personal_comment` | Texte nullable, un commentaire par suivi. Les espaces seuls effacent le commentaire. Préserver les retours à la ligne, refuser NUL et appliquer une borne de 4 000 scalaires Unicode. |
| `personal_collection` | UUID stable, propriétaire `profile_id` avec cascade, nom non vide d’au plus 255 scalaires Unicode, unicité `(profile_id, normalized_name)`. Normaliser la casse et les espacements et conserver les accents significatifs. |
| `collection_member` | PK `(collection_id, entry_id)`, `profile_id` commun aux deux FK composites avec cascade. Référencer `personal_collection(profile_id, id)` et `library_entry(profile_id, id)` avec les contraintes UNIQUE correspondantes. Index inverse par profil et entrée. |
| `profile_sort_criterion` | FK profil avec cascade. Deux portées, catalogue et bibliothèque. Une ligne par critère, avec identifiant de critère stable, direction et position. Unicité de la position et du critère dans chaque couple profil–portée. Absence de lignes pour le tri par défaut. |

**Sagas.** Les adhésions communes sont explicites, partagées et indépendantes du type du média. Conserver intégralement les libellés historiques, les références fournisseurs et les attributions. Aucune adhésion automatique à partir de noms rapprochés. En L8.3, proposer la réutilisation d'une saga homonyme via un avertissement non bloquant, et les rapprochements issus de ces libellés avec confirmation explicite. Les sagas communes deviennent le mécanisme principal de regroupement et de navigation. La présentation des métadonnées historiques sera affinée pour limiter les redondances. Une saga peut rester vide. Supprimer une saga supprime ses liens et conserve les titres. Supprimer un titre autorisé supprime ses liens et conserve ses sagas. Réordonner la liste en une transaction avec une stratégie compatible avec l'unicité immédiate des positions SQLite.

**Commentaires et collections.** L'accès aux données personnelles passe par le contexte du profil actif dans les chemins fonctionnels, en plus de la contrainte SQL d'appartenance commune pour les collections. Modifier ou effacer un commentaire laisse le suivi en place. Retirer un titre de la bibliothèque supprime le commentaire et les adhésions de ce suivi, ainsi que sa couverture personnelle selon le comportement actuel. Réajouter le titre crée un nouveau suivi sans restaurer ces données. Supprimer une collection efface ses adhésions. Supprimer un profil efface ses collections, suivis et préférences. Les collections vides sont conservées.

**Rust.** Garder les métadonnées catalogues typées et leurs attributions. Introduire des types et opérations de persistance ciblés pour les nouveaux agrégats, avec validation commune entre écriture fonctionnelle et import. Utiliser le propriétaire SQLite et ses transactions existantes. Pour le transfert, garder une représentation explicite du format portable et reconstruire les valeurs dérivées, dont le nom normalisé d'une collection. Préserver les UUID des sagas et des collections, ainsi que les UUID existants des œuvres et suivis.

## Tris et index

En L8.2, traduire les critères typés en expressions SQL autorisées. Appliquer les filtres à la même population que le tri et paginer après le tri complet. Pour chaque expression, ordonner d'abord les valeurs renseignées, puis la valeur dans la direction demandée, puis départager par titre normalisé croissant et enfin par UUID d'œuvre croissant. Les chaînes de critères enregistrées sont remplacées atomiquement. Conserver les critères propres à un média et les ignorer temporairement quand le filtre de type ne permet pas de les comparer. Réactiver ces critères à la sélection du type approprié.

Les critères stables sont les suivants. Catalogue et bibliothèque partagent `title`, `release_date`, `shared_mean_rating`, `media_type` et `release_state`. `personal_rating` et `consumption_status` sont réservés à la bibliothèque.

| Média | Identifiants | Données existantes |
| --- | --- | --- |
| Livre | `book_page_count`, `book_author` | `page_count`, premier contributeur `authors`. |
| Film | `film_duration`, `film_director` | `duration`, premier contributeur `directors`. |
| Série TV | `series_seasons_count`, `series_episodes_count`, `series_episode_duration` | `seasons_count`, `episodes_count`, `episode_duration_minutes` pour une durée fixe. |
| Anime | `anime_seasons_count`, `anime_episodes_count`, `anime_episode_duration` | Mêmes champs que les séries, pour le type Anime. |
| Manga | `manga_chapters_count`, `manga_volume_count`, `manga_author` | `chapters_count` et `volume_count` pour les séries, premier contributeur `authors`. |
| BD et comics | `comics_volume_count`, `comics_author` | `volume_count` pour les séries, premier contributeur `writers`. |

L8.2 compare les dates partielles chronologiquement à leur précision d'origine. Pour une même période, la précision supérieure précède la précision inférieure dans les deux directions. L8.2 distingue zéro connu et valeur absente, traite la durée variable comme absente, utilise la moyenne à la précision affichée et applique un ordre de types et statuts indépendant de la langue. Les champs inapplicables au format courant sont exclus. Aucune date d'ajout, d'activité personnelle ou de modification ne sert aux tris.

Les séquences croissantes de L8.2 suivent l'ordre des types Livre, Film, Série TV, Anime, Manga, BD et comics. Le statut de publication suit À paraître, En cours, En pause, Terminé et Annulé. Le statut de consommation suit À consommer, En cours, Terminé et Abandonné. Ces séquences sont indépendantes des traductions. Le titre normalisé croissant départage les égalités lorsqu'aucun tri de titre explicite n'est configuré. L'UUID départage les dernières égalités.

Conserver l'index existant `media_catalog_order(normalized_title, id)` et les index de filtrage actuels. Ajouter les index nécessaires aux nouvelles clés étrangères et aux parcours saga/collection. Mesurer en L8.2 avec `EXPLAIN QUERY PLAN` et un jeu représentatif de plusieurs profils, types et filtres avant d'ajouter un index de tri. Les permutations multicritères, les directions mixtes et l'expression de gestion des valeurs absentes limitent la couverture par index. La sélection aléatoire L8.4 utilise l'ensemble filtré indépendamment de l'ordre et de la pagination.

## Archives et installations existantes

- Utiliser un écrivain `.vault` v2 avec le même encadrement général et les mêmes contrôles de taille et d'intégrité. Le JSON v2 contient deux objets stricts, `data` pour les données historiques et `foundation` pour les sagas avec leurs œuvres ordonnées, commentaires, collections, adhésions et tris par profil et vue. L'ordre des critères et des œuvres de saga est porté par leurs tableaux JSON. Utiliser des UUID portables, contrôler doublons, positions, types, références et appartenance des suivis avant publication. Déduire le propriétaire d'une adhésion depuis ses deux références concordantes. Conserver les sources, couvertures, dates partielles et valeurs de suivi dormantes.
- Lire explicitement v1 et v2 selon la version de l'enveloppe, puis convertir v1 vers le modèle courant avec commentaires absents et listes nouvelles vides. Préserver la représentation stricte de v1 et vérifier de vrais fichiers issus de 0.1.0. Traiter les futures versions inconnues comme incompatibles. Le lecteur 0.1.0 refusera les archives v2. L'écriture et le réexport d'une sauvegarde produisent exclusivement le format v2. Le réexport conserve la date et laisse le fichier sauvegardé intact.
- Utiliser cette lecture commune pour aperçu, restauration locale, import externe et récupération au démarrage. Inclure les nouvelles données dans la détection de changement utilisée par les sauvegardes quotidiennes, et dans les vérifications de la sauvegarde de sécurité. Restaurer les relations dans l'ordre des dépendances en une transaction. Vérifier la réinitialisation du contexte actif après remplacement, dont les préférences dérivées du profil. La sauvegarde reste un instantané complet en clair, avec les données personnelles de tous les profils. Aucun export sélectif dans L8.1.
- Le schéma préproduction passe de 9 à 10. Préparer un export v1 depuis Vault 0.1.0, ou choisir une sauvegarde v1 vérifiée déjà présente, puis restaurer l'archive dans une nouvelle base via la récupération existante. L'ancienne base est préservée. En l'absence d'archive, rouvrir les données avec Vault 0.1.0 pour l'obtenir avant de basculer. La consolidation du schéma et la stratégie de migration de production relèvent de la préparation de la 1.0.0.
- Qualifier Windows et Android dans les deux sens via l'archive, y compris le sélecteur de documents Android. Version applicative 0.2.0, schéma SQLite et version de l'archive évoluent séparément.

## Mise en œuvre et qualification

1. Figer les invariants et le parcours 0.1.0 retenu. Constituer un petit jeu d'archives provenant du tag 0.1.0 avec deux profils, des suivis distincts d'une même œuvre, les métadonnées historiques, des suivis dormants, des couvertures et des attributions.
2. Modifier le schéma initial et son empreinte et ajouter les opérations Rust. Tester sur SQLite les clés composites, doublons, cascades, refus de suppression d'œuvre encore suivie, retrait puis réajout, réordonnancement atomique et isolation lors d'un changement de profil. Vérifier le refus d'une base incompatible sans altération.
3. Ajouter le lecteur strict v1 et le parcours v2 commun. Couvrir les allers-retours v2, les vraies archives v1, les références invalides et interprofils, la version inconnue, les archives tronquées, l'échec transactionnel, la récupération après interruption, les sauvegardes de sécurité et la détection de changement quotidienne.
4. Exécuter les vérifications Rust, SQLite, formatage, lint et frontières applicables. Vérifier la stabilité des contrats IPC existants et la sérialisation des parcours de sauvegarde. Réaliser les transferts natifs Windows ↔ Android au stade de qualification, avec une recette de restauration 0.1.0 et de retour après échec. Conserver les contrôles Windows et Linux en CI et demander une revue indépendante du candidat stabilisé.
5. Intégrer le socle au point approuvé par le propriétaire. L8.2 qualifie ensuite le tri combiné aux filtres et la pagination, L8.3 les sagas communes et le filtrage, L8.4 le tirage sur l'ensemble filtré et le Lot 9 les usages personnels.
