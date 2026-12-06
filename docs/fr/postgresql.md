# Utiliser PostgreSQL pour un service Kiros { #operate-a-postgresql-backed-factory }

Deux instances Kiros peuvent recevoir la même demande de livraison approuvée. Elles retrouvent le même ID de livraison et le même reçu du provider. Fais pointer les hosts d’un même workspace et repo vers la même base PostgreSQL en lecture-écriture et le même binding de repo protégé. Les clients, workers et extensions continuent à utiliser le contrat HTTP/JSON v2.

## Configurer le registry qui fait autorité { #set-up-the-authority }

1. Prépare PostgreSQL 16 ou plus récent et installe Kiros avec l’extra `postgres` sur chaque host. Depuis les sources, lance `python -m pip install '.[postgres]'`. Alloue une base et un compte de service. Le premier enrôlement crée le schéma `kiros_v2` et ses tables dans une transaction. Tu peux utiliser un rôle de migration distinct, puis donner au runtime le droit d’utiliser le schéma et les droits SELECT, INSERT, UPDATE et DELETE sur les tables. Garde la création de schéma et la propriété des objets sous contrôle du service.
2. Dans le checkout Git qui fait autorité, applique le plan avec un binding *local*. Configure les clients distants avec un binding *hosted* vers les mêmes IDs de workspace et repo. Renseigne le fichier privé `state_root/postgres.json` **avant la première opération du registry**. Renseigne une seule référence de connexion. Ici, `kiros_service` est un service libpq enregistré par l’opérateur. Tu peux aussi utiliser `{"dsn_env":"KIROS_DATABASE_URL"}` et fournir cette variable au service. Le fichier contient uniquement la référence. Donne les accès et permissions de fichier à l’identité du contrôleur. Configure le transport et la vérification d’identité dans la connexion du service. [Setup et commandes d’opération](operation.md)
3. Configure tous les hosts pour le même scope, le même checkout d’autorité et le même répertoire d’état protégé. Démarre `kiros serve` derrière une seule origine HTTPS publique. Partage les mêmes grants, enrôlements de providers et mappings d’identité. Le service et ses administrateurs ont l’accès SQL direct. Les workers et utilisateurs passent par les autorisations Kiros.
4. Appelle `contract.describe` sur chaque host. Soumets un objectif sur l’un et vérifie que l’événement apparaît sur l’autre. Le premier enrôlement écrit l’ID d’instance de la base dans `postgres-bound.json`. Garde ce marqueur avec les fichiers protégés. Avant toute lecture ou écriture, Kiros vérifie l’ID de base et la version du schéma. Le démarrage s’arrête si le fichier de connexion manque après enrôlement, si l’instance a changé ou si le répertoire d’état contient déjà des registries SQLite. Une migration SQLite vers PostgreSQL se prépare séparément. Cette release ne propose pas d’import d’historique entre moteurs.

```json
{"service":"kiros_service"}
```

## Où vont les données partagées ? { #place-shared-data }

| Stockage | Données | Ce que les hosts doivent partager |
| --- | --- | --- |
| PostgreSQL | Révisions d’objectifs, projections, ACL, reçus, curseurs, événements, générations de lease, état du travail, entrées immuables, preuves, octets d’artefacts, effets, releases contrôlées, drafts GitHub et verrous de publication | Tous les contrôleurs et le pool utilisent la même base en lecture-écriture. Le failover doit préserver les reçus et les verrous déjà enregistrés. |
| Système de fichiers protégé | Binding d’installation, politique, packs épinglés et entrées, marqueur de pause de restauration, journaux d’intake ou de campagne facultatifs, mappings de providers et identité du registry | Monte un répertoire protégé par repo avec renames atomiques cohérents et verrous de fichiers consultatifs. Un seul writer gère la config et les upgrades. Les répertoires temporaires des workers peuvent rester locaux. |
| Repo Git d’autorité | Objets Git de baseline et de révision candidate, refs conservées, refs de branche cible et clones configurés sous contrôle opérateur | Chaque réplique résout les mêmes objets et refs. Partage le checkout de service avec ses verrous Git ou utilise les mêmes chemins de montage vers le système de fichiers de référence. Garde les worktrees de runtime séparés. |
| Enrôlement et providers upstream | Grants d’identité, credentials référencés par les hosts, environnement de déploiement ou état de la forge | Garde une seule version des grants et mappings. Arrête les demandes et envois avant une rotation coordonnée. Un effet peut survivre au processus qui l’a lancé. |

Une installation multi-host partage aussi le système de fichiers protégé et l’autorité Git. Des checkouts séparés et modifiables ou des grants obsolètes peuvent produire des désaccords sur la révision, la politique ou l’identité. Les responsables du service contrôlent l’accès à toute la base. Les octets d’artefacts occupent de la place dans PostgreSQL et ses backups. Le transfert est limité à 64 Mio par artefact. Dimensionne la base et la maintenance selon la rétention des repos.

## Concurrence et reprise { #concurrency-and-failure }

Chaque transaction prend un verrou consultatif PostgreSQL pour le scope workspace et repo. Tous les hosts utilisent le même reducer que l’implémentation SQLite locale. Le verrou couvre les lectures liées aux autorisations, les versions, les reçus, les mises à jour et l’ordre des événements. Des scopes indépendants peuvent avancer en parallèle. Le contrôleur lit l’horloge de la base après acquisition du verrou pour dater les leases et curseurs. Si l’attente du verrou dépasse sa limite, la requête renvoie une indisponibilité. Rejoue l’écriture avec la même clé et le même payload. PostgreSQL libère le verrou en fin de transaction. [Verrous PostgreSQL](https://www.postgresql.org/docs/16/explicit-locking.html)

Le dispatcher réserve l’effet dans le registry avant de contacter le provider. Le provider release de référence compare le déploiement précédent, écrit le contenu et persiste son reçu dans une transaction séparée. L’adaptateur forge verrouille la cible de façon durable et garde les envois ambigus à réconcilier. Après un restart, le contrôleur relit la réservation et l’observation provider. Pour offrir les mêmes garanties, un adaptateur tiers doit pouvoir retrouver un effet durablement, dédupliquer et vérifier les préconditions de la cible. [Livraison et réconciliation](host-conformance.md)

Si ton schéma PostgreSQL date d’avant les quotas de snapshots, le responsable de migration peut construire l’index de lecture sur la table active. Il est inclus dans les nouvelles installations. Les quotas s’appliquent aux deux versions. [Budgets de lecture et curseurs](integration-contract.md)

```sql
CREATE INDEX CONCURRENTLY IF NOT EXISTS registry_cursor_reader
ON kiros_v2.registry_cursors (workspace_id, repository_id, principal, method, watermark);
```

## Sauvegarder et restaurer { #back-up-and-restore }

1. Suspends l’intake, les workers, la réconciliation et les envois aux providers. Laisse finir les opérations en cours, note la position du flux par repo et identifie les effets dont le résultat reste à observer. Garde les writers upstream bloqués le temps du backup.
2. Protège la destination du backup. Exporte le schéma Kiros complet avec un compte qui accède à toutes ses tables. Au même point de reprise, prends un snapshot des fichiers protégés, objets Git d’autorité et refs conservées. Prépare une récupération séparée des grants, credentials et références de connexion sous contrôle du service. Les commandes `kiros registry export` et `registry restore` gèrent les archives SQLite et refusent les bindings PostgreSQL.
3. Pendant la reprise, garde les anciens contrôleurs, workers de provider et writers externes bloqués. Restaure vers une base vide avec les rôles attendus. Restaure les fichiers protégés, objets Git et `postgres-bound.json` associés. Crée `restore-paused` dans le répertoire d’état protégé de chaque repo **avant** de démarrer le service. La base restaurée garde son ID.
4. Garde le trafic et les envois suspendus pendant que tu vérifies les pins, les grants actuels, les objets candidats et les positions d’événements. Compare les réservations restaurées aux déploiements et reçus réels, y compris les changements après le backup. Si l’effet reste incertain, garde la cible bloquée. Lance ensuite `kiros registry resume` sur chaque binding d’autorité. Il revérifie les effets en cours et en réconciliation. Rouvre le trafic après validation de tous les scopes.

```sh
umask 077
pg_dump --format=custom --schema=kiros_v2 --dbname='service=kiros_backup' --file=kiros.dump
pg_restore --single-transaction --exit-on-error --dbname='service=kiros_recovery' kiros.dump
```

Les noms de service ciblent les connexions de sauvegarde et de reprise. L’archive native restaure le schéma et les données transactionnelles. Restaure les rôles de base et le système de fichiers séparément. [pg_dump](https://www.postgresql.org/docs/16/app-pgdump.html) · [pg_restore](https://www.postgresql.org/docs/16/app-pgrestore.html)

## Tester un changement de déploiement en local { #verify-a-deployment-change-locally }

```sh
python -m pip install -e '.[postgres,dev]'
KIROS_TEST_POSTGRES=1 python -m unittest discover -s tests -p test_postgres.py -v
```

La suite démarre un PostgreSQL 16 vide dans Docker sur un port local temporaire, puis le supprime. Elle génère des credentials jetables, fait concourir l’enrôlement et la soumission, teste la révocation et l’expiration d’ACL, compare les réservations de slots et vérifie les réponses ambiguës du provider. Elle joue aussi un dump et une restauration natifs, puis déploie un artefact réel via deux processus HTTP indépendants. Les deux doivent retrouver le même reçu et un seul effet enregistré.
