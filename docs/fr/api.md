# Référence API

Envoie une requête JSON à `kiros api` depuis le dépôt. Les mêmes méthodes sont disponibles avec `POST /api` sur le socket de `kiros serve`.

```sh
echo '{"method":"objective.add","params":{"intent":"Examiner les tests","deliverables":["report"]}}' | kiros api
```

| Méthode | Paramètres (optionnels entre crochets) | Résultat |
| --- | --- | --- |
| `project.inspect` | — | Pratiques existantes ou suggérées et mode de stockage (`git` ou `local`) |
| `project.configure` | practices, [previous], [storage] | Choisis `git` ou `local`. Omettre `storage` conserve le mode actuel. Enregistre les pratiques et initialise l’index manquant. Renvoie son chemin dans `memory`. Pour une mise à jour, fournis les pratiques lues précédemment. |
| `objective.add` | intent, [deliverables], [id], [source], [waitsFor] | Ajoute la demande à la file. Réutilise le même ID pour réessayer la même demande. |
| `objective.list` | — | File dans l’ordre d’ajout |
| `objective.get` | id | Objectif, notes, versions des résultats et `memory` (chemin de l’index dans le checkout, ou null si absent du commit de départ ou de la copie locale initiale) |
| `objective.start` | id | Copie de travail et pratiques retenues |
| `objective.finish` | id, body, [deliverables], [checks] | Vérifie le commit et enregistre la revue ou le rapport Markdown |
| `objective.complete` | id, review | Accepte la dernière revue vérifiée et renvoie l’objectif avec `status` et `phase` à `done` |
| `result.get` | id, [number] | Revue, commits, patch et sorties des vérifications |
| `result.publish` | id | Ouvre ou met à jour la draft PR |
| `objective.note` | id, text, [kind], [notify], [priority], [key], [category], [cause], [practice] | Ajoute une observation. Utilise `friction` pour une difficulté récurrente. |
| `improvement.list` | — | Regroupe les difficultés par description. Relie un objectif de suivi avec `source`. |

À la création, `deliverables` contient les types exigés, par exemple `["pr","report"]`. Omettre le champ laisse le choix à l’agent. Au cadrage, `requestedDeliverables` dans `objective.plan` permet de consigner les types explicitement demandés en prose. Le plan peut proposer et réviser la liste en conservant les types exigés. À la livraison, `body` contient la revue commune. Chaque élément de `deliverables` peut être un type seul ou un objet avec `kind`, `title` et un `body` Markdown. Le texte est enregistré avec cette version du résultat. Si tu omets la liste, la revue sert de contenu aux types prévus. La PR s’ouvre par un appel séparé à `result.publish`.

Les livraisons possibles sont `patch`, `report`, `artifact` et `pr`. Un résultat contient le format du patch dans `patchEncoding` (`utf8` ou `base64`). `kiros patch ID` produit directement les octets du patch. `stale` vaut vrai si le commit de la copie de travail a changé, et null si Kiros ne peut pas le lire. Fournis `number` pour consulter une version précédente.

La publication exige des vérifications réussies, une origine GitHub, le droit de pousser et une CLI `gh` authentifiée. Après une modification, termine à nouveau l’objectif pour vérifier le nouveau commit. [Construire un client](build.md)

## Accepter une revue

Lis `kiros review ID REVUE`. Pour accepter cette version, exécute `kiros complete ID REVUE` ou appelle `objective.complete` avec le même identifiant et le numéro de revue. Kiros exige la dernière revue réussie, son commit vérifié dans la copie de travail et la résolution des décisions en attente. Répéter la commande pour la même revue renvoie l’objectif terminé.

Kiros conserve le numéro accepté dans les notes de l’objectif. Une revue acceptée satisfait toujours une dépendance `ready`. Une dépendance `integrated` exige aussi que le commit vérifié figure dans l’historique de départ. Pour reprendre le travail, demande un suivi sur la revue acceptée.

## Suivre une réponse à une revue

Pour demander une suite, envoie `{"method":"objective.followUp","params":{"id":"exports","review":12,"text":"Montre le résultat avec un CSV vide."}}`. Remplace `12` par le `number` de la dernière revue. Chaque revue accepte une demande de suite. Répéter le même texte réutilise la demande enregistrée.

Dans la réponse à `objective.get`, l’objet `followUp` permet de suivre le travail.

- `dispatch` indique si la demande a été transmise au runtime. Avec `sent`, le playbook peut encore être en attente de sélection.
- `previousPlaybook` rappelle le choix précédent. Le worker publie son nouveau choix avec `objective.plan`, en passant `playbook` et `followUpOf: 12`. Le champ `followUp.playbook` contient alors le nom retenu, même si le routeur a choisi le même.
- `answer` contient le numéro de la première revue livrée en réponse. Passe ce numéro à `result.get` pour la lire. Son champ `followUpOf` renvoie à la revue 12.

## Coordination

| Méthode | Paramètres | Résultat |
| --- | --- | --- |
| `objective.run` | id, [runtime] | Lance ou retrouve le terminal principal. Runtime vaut codex ou claude. |
| `objective.handoff` | id, from, runtime, checkpoint | Passe le token du propriétaire actuel dans from. Enregistre la synthèse et change de session. |
| `objective.followUp` | id, review, text | Rouvre la dernière version, transmet la demande au routeur et renvoie le statut d’envoi. |
| `objective.plan` | id, [followUpOf], [playbook], [title], [requestedDeliverables], [deliverables], [steps], [revision] | Envoie le titre court avec les premières étapes. Omettre le titre lors des révisions conserve sa valeur. |
| `step.start` | id, step | Démarre une étape disponible. Plusieurs étapes indépendantes peuvent avancer ensemble. |
| `step.done` | id, step, evidence | Termine une étape en cours avec sa preuve. |
| `objective.dependencies` | id, waitsFor | Remplace les prérequis avant le démarrage. |
| `objective.gate` | id, [step] | Renvoie open, reasons, waitsFor et proofs. |
| `objective.signal` | id, name, evidence | Enregistre un jalon nommé et sa preuve. |
| `objective.context` | id, text, [notify], [priority], [key] | Ajoute du contexte pour les workers. |
| `worker.attach` | id, name, provider, address | Relie un terminal, une URL ou une référence personnalisée. |
| `worker.detach` | id, name | Retire le lien vers le worker. |
| `decision.ask` | id, text, [key], [category], [priority], [evidence], [recommendation], [blocks], [owner], [options], [expiresAt], [cause], [practice] | Ouvre une décision ou enregistre une recommandation de routine autorisée. Une question non critique exige la trace des recherches. |
| `improvement.propose` | id, text, [key], [evidence] | Soumet une pratique dans l’inbox. |
| `inbox.list` | [scope] | Liste les éléments ouverts et les dépôts inaccessibles. all agrège les dépôts locaux. |
| `decision.renew` | ref, revision, [expiresAt] | Rouvre une question refusée ou expirée sur décision humaine. |
| `improvement.metrics` | — | Propositions, objectifs concernés et taux avant/après adoption par cause et playbook. |
| `inbox.resolve` | ref, answer, [outcome], [revision], [commit] | Enregistre la réponse. Pour une décision humaine, `notification.state` indique `sent`, `no_owner`, `unavailable` (réessaie la même réponse) ou `unconfirmed` (vérifie le terminal). |

Dans `waitsFor`, utilise un ID pour attendre un résultat vérifié, ou un objet `{"id":"api","when":"integrated"}`. Un jalon utilise `"when":"signal:contrat"`. Les priorités sont `routine`, `normal` et `critical`. Réutilise la même `key` pour réessayer un envoi dans l’inbox. Les clients du socket sont de confiance et peuvent consulter l’inbox locale multi-dépôts. [Piloter un objectif](coordination.md)

Chaque étape a un identifiant stable, un titre et des prérequis facultatifs, par exemple `{"id":"tests","title":"Tester les permissions","after":["routes"]}`. Pour réviser le plan, passe sa `revision` courante et la liste complète. `objective.get` renvoie `phase` et `plan`, avec état, décisions et preuve de chaque étape. Dans `decision.ask`, `blocks:["routes"]` vise cette étape et ses dépendants. Omettre `blocks` suspend tout l’objectif. La réponse lève uniquement la décision correspondante.

Une question identique réutilise sa référence. Utilise une clé stable si tu dois distinguer deux demandes. `options` est une liste de réponses, `owner` identifie le décideur dans ce client local de confiance et `expiresAt` est une date ISO avec fuseau horaire. Pour refuser, envoie `outcome:"rejected"` et le motif dans `answer`. Une question refusée ou expirée continue à bloquer le travail. Après renouvellement, la prochaine réponse doit inclure la nouvelle révision.

`objective.list` et `objective.get` renvoient le libellé dans `title` et la demande complète dans `intent`. Sans titre publié, le libellé reprend la première ligne de la demande.
