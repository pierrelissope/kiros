# Lance un service Kiros partagé { #run-a-shared-kiros-service }

Tu veux partager Kiros avec ton équipe ? Mets le registry sur un host. Chacun garde son checkout, les workers prennent les jobs dans la même file et l’équipe voit ce qui a été livré. Pour partager les slots entre repos ou lancer plusieurs contrôleurs, vois [les pools de workers](workspace-pools.md) et [PostgreSQL](postgresql.md).

## Prépare le host { #prepare-the-host }

Prépare un checkout Git sur le host qui fait autorité et applique un setup **local** avec les IDs voulus pour le workspace et le repo. Le host a besoin d’objets Git durables et d’un volume privé pour son état. `registry info` affiche le répertoire d’état. Fournis une configuration au service, comme ci-dessous. Génère un identifiant de service à forte entropie via le mécanisme de provisioning de ton organisation. Mets son digest SHA-256 en hexadécimal dans le fichier et fournis sa valeur au client séparément.

```json
{
  "public_origin": "https://factory.example.org",
  "repositories": [
    {"workspace_id":"engineering","repository_id":"reports","repository":"/srv/kiros/reports","state_root":"/srv/kiros/state/reports"}
  ],
  "principals": [
    {"id":"intake","token_sha256":"REPLACE_WITH_TOKEN_SHA256","grants":[
      {"workspace_id":"engineering","repository_id":"reports","capabilities":["contract.read","objective.write","objective.read","run.start","run.read","source:chat"]}
    ]}
  ]
}
```

## Démarre le service { #start-the-service }

Lance `kiros serve --config /srv/kiros/service.json --listen 127.0.0.1 --port 8765`. Expose le service via un reverse proxy TLS. Le service recharge les grants des identités et vérifie le scope des appels RPC et des transferts de fichiers. Utilise une identité distincte par vérificateur, par source d’intake et par rôle d’approbation. Les rôles utilisent `role:NAME`, les émetteurs de checks protégés utilisent les grants enregistrés pour leur rôle et leur check, et les actions fournisseur utilisent `delivery:ACTION`. Regarde la capability exigée pour chaque appel RPC dans le catalogue avant d’enrôler une identité. Les identifiants fournisseur appartiennent à l’identité distincte du service ou de l’adaptateur. Un client portable peut démarrer avec un seul scope et le probe d’intake livré avec Kiros. [Schéma du protocole](../../contracts/protocol.schema.json)

## Connecte les clients et les workers { #connect-clients-and-workers }

Configure chaque clone client avec `state: "hosted"`, les mêmes IDs de workspace et de repo, et `service_url` égal à l’origine publique. Passe l’identifiant du client via `KIROS_TOKEN`. Les commandes utilisent alors le registry hébergé. L’enrôlement d’un worker est limité à son scope côté service. Le worker a toujours besoin de son propre checkout et de procédures épinglées. Le client peut se déconnecter après la soumission. Un worker séparé peut publier une révision candidate encore locale via un bundle Git vérifié. Le service envoie les livraisons autorisées en attente et réconcilie les réponses ambiguës. HTTP sur loopback est pris en charge pour les tests d’intégration.

## Configure la livraison et la vérification { #configure-delivery-and-verification }

Le profil installé est un snapshot. Pour appliquer une politique d’organisation, place un fichier `policy.json` conforme au schéma dans le répertoire privé du registry qui fait autorité, puis relis et applique un nouveau plan de setup. Le code de la révision candidate ne peut pas modifier cette entrée depuis son checkout. Gère les fournisseurs de confiance via `providers.json` dans le répertoire d’état privé.

Une draft PR GitHub demande un mapping explicite des repos et branches, un accès Git limité au scope et une identité `gh` autorisée. Un merge encadré demande aussi un writer exclusif enrôlé pour la cible et des protections compatibles chez le fournisseur. L’environnement de référence contrôlé conserve les octets exacts de chaque déploiement observé. `kiros environment staging --output artifact.bin` récupère la release actuelle auprès de l’autorité. Une destination de production peut enrôler sa propre implémentation de comparaison, d’envoi et de lecture. [Enrôler un adaptateur](extension-authoring.md)

Un check GitHub protégé peut tourner dans un repo de vérification enrôlé séparément. Prépare la requête limitée à son scope avec `github-ci prepare`, puis importe le run GitHub Actions terminé. Kiros vérifie le workflow, les sources de vérification, la révision du checkout, la tentative et l’artefact avant d’enregistrer la preuve. [Guide de la CI protégée](protected-github-ci.md)

## Reprends une livraison après un restart du contrôleur { #recover-a-delivery-after-a-controller-restart }

Le service hébergé lance un dispatcher par repo configuré. Si la forge d’un repo répond lentement, les autres dispatchers continuent. Chaque dispatcher revérifie les grants actuels du demandeur, les décisions et le binding exact avant de reprendre une draft PR ou un merge encore en preflight.

Une draft PR GitHub peut reprendre depuis son premier lookup ou depuis la branche de proposition vérifiée. Le contrôleur enregistre le point de soumission juste avant de créer la PR. Pour un merge encadré, il enregistre ce point sous le lock du repo et de la branche, juste avant le merge conditionnel. Tant qu’une écriture est incertaine, le contrôleur relit l’état du fournisseur. Un merge incertain conserve son verrou de branche. Annuler pendant le preflight ne libère que le verrou de cette livraison.

Laisse les contrôleurs qui utilisent l’ancien protocole de merge terminer avant de mettre à jour un ledger fournisseur partagé. Un ancien verrou sans point de soumission enregistré demande une lecture qui fait autorité. Une sauvegarde restaurée en pause demande aussi cette réconciliation.

Si une réservation a été annulée alors qu’elle était encore en file, fais une nouvelle demande avec une nouvelle clé d’opération, la version du run à jour et les décisions requises. La nouvelle réservation a son propre ID. Les reçus d’origine restent dans l’audit. Une demande qui a peut-être déjà atteint le fournisseur continue avec l’identité d’effet d’origine.
