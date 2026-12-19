# L8.1 — Proposition de socle de données

Conception soumise à validation pour [L8.1 (#82)](https://github.com/Syht/vault-app/issues/82). L8.1 prépare la persistance des sagas, commentaires, collections et, sous réserve de l'arbitrage ci-dessous, préférences de tri. Les commandes et interfaces fonctionnelles arrivent en L8.2, L8.3 et Lot 9. L'enrichissement, l'import CSV et la synchronisation sont hors périmètre.

## État du jalon 0.1.0

- SQLite utilise un schéma initial STRICT, actuellement en version 9, contrôlé par version et empreinte déterministe. Une incompatibilité laisse la base en place et déclenche le parcours de récupération. Le catalogue est partagé et chaque couple profil–œuvre possède au plus une entrée de bibliothèque. Le retrait de cette entrée supprime déjà sa couverture personnelle. Une œuvre suivie reste protégée par la clé étrangère restrictive.
- Dans Rust, `MediaDetails::Book.series` est une série littéraire et `MediaDetails::Comics.cycle` un cycle d'album autonome. Les deux utilisent `media.series`. `MediaDetails::Film.saga` utilise `media.saga`. `SERIES` peut aussi désigner un type audiovisuel ou un format de publication. Les champs textuels existants sont des métadonnées propres au média. La saga de film peut notamment provenir de TMDB ou de Wikidata, avec attribution de champ séparée.
- Les sauvegardes manuelles, quotidiennes et de sécurité et les exports partagent le format logique `.vault` v1. Le JSON strict contient profils, œuvres avec sources et attributions, suivis et descripteurs de couvertures. Les JPEG sont stockés séparément dans l'archive. Les préférences d'installation et les identifiants fournisseurs sont hors archive. L'import vérifie l'archive en staging privé et remplace les données fonctionnelles en transaction, avec sauvegarde de sécurité lorsque nécessaire. La récupération au démarrage importe vers une nouvelle base et publie sa sélection après vérification.

## Modèle proposé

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

| Persistance proposée | Clés et invariants |
| --- | --- |
| `saga` | UUID stable et nom non vide. Le nom est un libellé et peut être homonyme. |
| `saga_member` | PK `(saga_id, media_id)`, deux FK avec cascade, position entière positive unique par saga. Un même titre peut appartenir à plusieurs sagas. Index inverse sur `(media_id, saga_id)`. |
| `library_entry.personal_comment` | Texte nullable, un commentaire par suivi. Les espaces seuls effacent le commentaire. Préserver les retours à la ligne, refuser NUL et proposer une borne de 4 000 scalaires Unicode. |
| `personal_collection` | UUID stable, propriétaire `profile_id` avec cascade, nom non vide, unicité `(profile_id, normalized_name)`. Réutiliser la normalisation existante si son comportement sur accents et casse convient à la politique de nommage. |
| `collection_member` | PK `(collection_id, entry_id)`, `profile_id` commun aux deux FK composites avec cascade. Référencer `personal_collection(profile_id, id)` et `library_entry(profile_id, id)` avec les contraintes UNIQUE correspondantes. Index inverse par profil et entrée. |
| `profile_sort_criterion` | FK profil avec cascade. Deux portées, catalogue et bibliothèque. Une ligne par critère, avec identifiant de critère stable, direction et position. Unicité de la position et du critère dans chaque couple profil–portée. Absence de lignes pour le tri par défaut. |

**Sagas.** Les adhésions communes sont explicites, partagées et indépendantes du type du média. Conserver intégralement les libellés historiques, les références fournisseurs et les attributions. Aucune adhésion automatique à partir de noms rapprochés. Une éventuelle aide L8.3 à la sélection peut partir de ces libellés avec confirmation. Une saga peut rester vide. Supprimer une saga supprime ses liens et conserve les titres. Supprimer un titre autorisé supprime ses liens et conserve ses sagas. Réordonner la liste en une transaction avec une stratégie compatible avec l'unicité immédiate des positions SQLite.

**Commentaires et collections.** L'accès aux données personnelles passe par le contexte du profil actif dans les chemins fonctionnels, en plus de la contrainte SQL d'appartenance commune pour les collections. Modifier ou effacer un commentaire laisse le suivi en place. Retirer un titre de la bibliothèque supprime le commentaire et les adhésions de ce suivi, ainsi que sa couverture personnelle selon le comportement actuel. Réajouter le titre crée un nouveau suivi sans restaurer ces données. Supprimer une collection efface ses adhésions. Supprimer un profil efface ses collections, suivis et préférences. Les collections vides sont conservées.

**Rust.** Garder les métadonnées catalogues typées et leurs attributions. Introduire des types et opérations de persistance ciblés pour les nouveaux agrégats, avec validation commune entre écriture fonctionnelle et import. Utiliser le propriétaire SQLite et ses transactions existantes. Pour le transfert, garder une représentation explicite du format portable et reconstruire les valeurs dérivées, dont le nom normalisé d'une collection. Préserver les UUID des sagas et des collections, ainsi que les UUID existants des œuvres et suivis.

## Tris et index

En L8.2, traduire les critères typés en expressions SQL autorisées. Appliquer les filtres à la même population que le tri et paginer après le tri complet. Pour chaque expression, ordonner d'abord les valeurs renseignées, puis la valeur dans la direction demandée, et départager finalement par UUID d'œuvre croissant. Les chaînes de critères enregistrées sont remplacées atomiquement. Proposer de conserver les critères propres à un média et de les ignorer temporairement quand le filtre de type ne permet pas de les comparer. Réactiver ces critères à la sélection du type approprié.

Proposer titre et date de publication comme critères communs, note personnelle en bibliothèque et moyenne partagée si la requête expose la règle de calcul existante. Les critères par média peuvent inclure pages des livres, durée des films, saisons ou épisodes des séries et anime, chapitres des mangas en série et volumes des formats en série. Valider la liste, la comparaison des dates partielles et la comparabilité des champs avant de figer les identifiants portables. Aucune nouvelle date de suivi ou de modification.

Conserver l'index existant `media_catalog_order(normalized_title, id)` et les index de filtrage actuels. Ajouter les index nécessaires aux nouvelles clés étrangères et aux parcours saga/collection. Mesurer en L8.2 avec `EXPLAIN QUERY PLAN` et un jeu représentatif de plusieurs profils, types et filtres avant d'ajouter un index de tri. Les permutations multicritères, les directions mixtes et l'expression de gestion des valeurs absentes limitent la couverture par index. La sélection aléatoire L8.4 utilise l'ensemble filtré indépendamment de l'ordre et de la pagination.

## Archives et installations existantes

- Proposer un écrivain `.vault` v2 avec le même encadrement général et les mêmes contrôles de taille et d'intégrité. Ajouter sagas et adhésions, commentaires, collections et adhésions et préférences de tri si leur inclusion est approuvée. Utiliser des UUID portables, contrôler doublons, positions, types, références et appartenance des suivis avant publication. Déduire le propriétaire d'une adhésion depuis ses deux références concordantes. Conserver les sources, couvertures, dates partielles et valeurs de suivi dormantes.
- Lire explicitement v1 et v2 selon la version de l'enveloppe, puis convertir v1 vers le modèle courant avec commentaires absents et listes nouvelles vides. Préserver la représentation stricte de v1 et vérifier de vrais fichiers issus de 0.1.0. Traiter les futures versions inconnues comme incompatibles. Le lecteur 0.1.0 refusera les archives v2. Le format v2 est proposé dès le premier changement de représentation, sans export dégradé vers v1.
- Utiliser cette lecture commune pour aperçu, restauration locale, import externe et récupération au démarrage. Inclure les nouvelles données dans la détection de changement utilisée par les sauvegardes quotidiennes, et dans les vérifications de la sauvegarde de sécurité. Restaurer les relations dans l'ordre des dépendances en une transaction. Vérifier la réinitialisation du contexte actif après remplacement, dont les préférences dérivées du profil. La sauvegarde reste un instantané complet en clair, avec les données personnelles de tous les profils. Aucun export sélectif dans L8.1.
- Proposer la prochaine version du schéma préproduction (10 si la base de départ est toujours 9), avec nouvelle empreinte. Pour une installation 0.1.0, privilégier la préparation d'un export v1 avant mise à jour et l'import dans une base neuve via la récupération existante, qui conserve l'ancienne base. Une sauvegarde v1 vérifiée déjà présente est également utilisable. Si aucune archive n'existe, rouvrir les données avec 0.1.0 pour l'obtenir avant de basculer. Faire valider ce parcours et son ergonomie. Si un démarrage 0.2.0 sans export préalable doit être transparent, examiner une reprise ciblée depuis la seule empreinte 0.1.0, avec sauvegarde préalable, plutôt qu'une chaîne de migrations. Le schéma de production reste un chantier 1.0.0.
- Qualifier Windows et Android dans les deux sens via l'archive, y compris le sélecteur de documents Android. Version applicative 0.2.0, schéma SQLite et version de l'archive évoluent séparément.

## Arbitrages à valider

1. Confirmer l'appartenance à plusieurs sagas, l'ordre manuel et les noms de sagas homonymes. Valider la conservation des libellés historiques avec rapprochement manuel seulement.
2. Confirmer le commentaire unique et sa borne, la suppression des commentaires et adhésions au retrait du suivi et l'unicité des noms normalisés par profil.
3. Confirmer que L8.1 inclut la persistance portable des tris. Pour l'inclure dès ce lot, valider le vocabulaire initial des critères et le comportement des critères hors contexte avant de stabiliser v2. Sinon, reporter le stockage à L8.2 et décider alors du contrat portable.
4. Valider la relecture stricte v1, l'écriture v2 et le parcours export/récupération pour une installation 0.1.0, ou demander une reprise ciblée de sa base SQLite.

## Mise en œuvre et qualification après approbation

1. Figer les invariants et le parcours 0.1.0 retenu. Constituer un petit jeu d'archives provenant du tag 0.1.0 avec deux profils, des suivis distincts d'une même œuvre, les métadonnées historiques, des suivis dormants, des couvertures et des attributions.
2. Modifier le schéma initial et son empreinte et ajouter les opérations Rust. Tester sur SQLite les clés composites, doublons, cascades, refus de suppression d'œuvre encore suivie, retrait puis réajout, réordonnancement atomique et isolation lors d'un changement de profil. Vérifier le refus d'une base incompatible sans altération.
3. Ajouter le lecteur v1 et le parcours v2 commun selon les arbitrages. Couvrir les allers-retours v2, les vraies archives v1, les références invalides et interprofils, la version inconnue, les archives tronquées, l'échec transactionnel, la récupération après interruption, les sauvegardes de sécurité et la détection de changement quotidienne.
4. Exécuter les vérifications Rust, SQLite, formatage, lint et frontières applicables. Vérifier la stabilité des contrats IPC existants et la sérialisation des parcours de sauvegarde. Réaliser les transferts natifs Windows ↔ Android au stade de qualification, avec une recette de restauration 0.1.0 et de retour après échec. Conserver les contrôles Windows et Linux en CI et demander une revue indépendante du candidat stabilisé.
5. Intégrer le socle au point approuvé par le propriétaire. L8.2 qualifie ensuite le tri combiné aux filtres et la pagination, L8.3 les sagas communes et le filtrage, L8.4 le tirage sur l'ensemble filtré et le Lot 9 les usages personnels.
