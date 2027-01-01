# Référence API

Envoie une requête JSON à `kiros api` depuis le dépôt du projet. Les méthodes de lecture renvoient la file, des étapes ou des résultats enregistrés. Les méthodes d’écriture peuvent créer du travail ou modifier le projet. Le premier exemple met un objectif en file.

```sh
echo '{"method":"objective.add","params":{"intent":"Examiner les tests","deliverables":["report"]}}' | kiros api
```

Pour un client persistant, lance `kiros serve` et envoie le même JSON avec `POST /api` sur le socket Unix affiché. Les clients du socket ont tous les droits sur l’API. Les checks s’exécutent avec les permissions réseau et fichiers de ton compte. [Exemple de client en lecture seule](build.md)

| Méthode | Paramètres (optionnels entre crochets) | Résultat |
| --- | --- | --- |
| `project.inspect` | — | Pratiques existantes ou suggérées et mode de stockage (`git` ou `local`) |
| `project.configure` | practices, [previous], [storage] | Choisis `git` ou `local`. Omettre `storage` conserve le mode actuel. Enregistre les pratiques et initialise l’index manquant. Renvoie son chemin dans `memory`. Pour une mise à jour, fournis les pratiques lues précédemment. |
| `project.riskPolicy` | — | Lit la politique de fusion du clone |
| `project.setRiskPolicy` | previous, policy | Remplace la politique si elle correspond à `previous` |
| `project.privatePractice.list` | — | Liste les règles privées sous forme d’objets `{id, text, revision}` |
| `project.privatePractice.add` | text | Ajoute une règle privée ou renvoie la règle qui a déjà le même texte |
| `project.privatePractice.update` | id, revision, text | Remplace le texte et renvoie la règle modifiée |
| `project.privatePractice.delete` | id, revision | Supprime une règle privée et renvoie `{deleted: true}` |
| `objective.add` | intent, [deliverables], [id], [source], [waitsFor], [fileIds] | Ajoute la demande à la file. Réutilise le même ID pour réessayer la même demande. |
| `objective.list` | [includeSteps] | File dans l’ordre d’ajout |
| `objective.get` | id | Objectif, notes, versions des résultats et `memory` (chemin de l’index dans le checkout, ou null si absent du commit de départ ou de la copie locale initiale) |
| `objective.start` | id | Copie de travail et pratiques retenues |
| `objective.requeue` | id, previous, reason, confirm | Remet en file un objectif arrêté ou un objectif actif dont l’agent a quitté la session. |
| `objective.stop` | id | Arrête le travail et renvoie l’objectif arrêté. Son plan, sa copie de travail et ses revues restent consultables. |
| `objective.delete` | id | Retire de Kiros un objectif en file, arrêté ou terminé. Renvoie `{id, status: "deleted"}`. |
| `objective.finish` | id, body, [html], [deliverables], [checks], [mergeProof] | Vérifie le commit et enregistre la revue Markdown avec son HTML facultatif |
| `objective.complete` | id, review | Accepte la dernière revue vérifiée et renvoie l’objectif avec `status` et `phase` à `done` |
| `result.get` | id, [number] | Revue, commits, patch et sorties des vérifications |
| `result.publish` | id | Ouvre ou met à jour la draft PR |
| `result.merge` | id, number, method | Évalue et consigne une tentative de fusion pour une PR GitHub |
| `result.mergeHistory` | id | Lit les tentatives de fusion de l’objectif et leurs suites enregistrées |
| `result.recordMergeOutcome` | id, attempt, outcome, evidence | Consigne `reverted` ou `reworked` après une fusion automatique |
| `objective.note` | id, text, [kind], [notify], [priority], [key], [category], [cause], [practice] | Ajoute une observation. Utilise `friction` pour une difficulté récurrente. |
| `improvement.causes` | — | Liste les causes signalées dès la première observation. Chaque ligne contient `cause`, `objective`, `playbook` (initial ou null) et la pratique proposée dans `practice`. Les objectifs supprimés sont exclus. |
| `improvement.list` | — | Regroupe les difficultés par description. Relie un objectif de suivi avec `source`. |

À la création, `deliverables` contient les types exigés, par exemple `["pr","report"]`. Omettre le champ laisse le choix à l’agent. Au cadrage, `requestedDeliverables` dans `objective.plan` permet de consigner les types explicitement demandés dans le texte de l’objectif. Le plan peut proposer et réviser la liste en conservant les types exigés. À la livraison, `body` contient la revue commune. Chaque élément de `deliverables` peut être un type seul ou un objet avec `kind`, `title` et un `body` Markdown. Le texte est enregistré avec cette version du résultat. Si tu omets la liste, la revue sert de contenu aux types prévus.

Fournis une chaîne facultative `html` avec le `body` Markdown dans `objective.finish`. Passe le document complet, avec le CSS en ligne et les preuves intégrées sous forme d’URL `data:`. Kiros le conserve avec cette version de la revue. L’API du moteur le renvoie dans le champ `html` de `result.get`. Les revues enregistrées sans HTML gardent leur affichage Markdown.

Pour une PR prévue dans Kiros, conserve les paragraphes masqués `data-kiros-review-pr` du gabarit livré avec `kiros skill kiros-feature-review`. Le serveur web renseigne les deux liens à partir de l’URL de la PR publiée pour cette version.

L’agent prévoit une PR par défaut pour les changements à intégrer au dépôt. Une consigne explicite pour un autre mode de livraison, comme un import seul, prime. La PR par défaut figure dans `deliverables` dans le plan. Le champ `requestedDeliverables` consigne les demandes explicites.

La création, le lancement et l’enregistrement de la revue restent locaux. L’agent appelle séparément `result.publish` pour ouvrir ou actualiser la PR en brouillon à partir d’une revue enregistrée. La publication exige une revue à jour avec un livrable `pr`, un patch non vide et des contrôles réussis. Il faut aussi un remote GitHub `origin`, un accès en écriture et un `gh` authentifié. Si le commit change, vérifie-le de nouveau avant de publier. La fusion suit la politique du dépôt.

Les livraisons possibles sont `patch`, `report`, `artifact` et `pr`. Un résultat contient le format du patch dans `patchEncoding` (`utf8` ou `base64`). `kiros patch ID` produit directement les octets du patch. `stale` vaut vrai si le commit de la copie de travail a changé, et null si Kiros ne peut pas le lire. Fournis `number` pour consulter une version précédente.

Pour une nouvelle PR, Kiros prend le premier titre utilisable parmi les titres des livrables PR, le titre enregistré dans le plan de l’objectif, puis le sujet du commit vérifié. Rédige un titre descriptif sur une ligne, avec 72 caractères au maximum, selon les conventions du dépôt. Kiros exclut le texte de la demande et sa première ligne. Si aucun titre ne convient, la publication échoue avant le push. Enregistre une nouvelle revue avec un titre de livrable PR valide, puis relance la publication. Une PR existante conserve son titre quand Kiros met à jour son commit et sa description.

## Fusion des PR

Pour un livrable PR, `result.get` renvoie la décision pour la base et le commit enregistrés dans `risk.disposition` (`human-review` ou `auto-merge-eligible`). Lis les motifs dans `risk.reasons` et les règles actuelles dans `risk.policy`. Un diff vide ou impossible à vérifier exige une revue humaine. Kiros vérifie séparément les contrôles GitHub lors de l’appel à `result.merge`.

### Configurer la politique de fusion

Lis `project.riskPolicy`. Dans `project.setRiskPolicy`, passe la réponse dans `previous` et les nouvelles règles complètes dans `policy`. Kiros refuse la modification si les règles ont changé entre-temps. Un nouveau clone utilise ces valeurs par défaut.

| Champ | Par défaut | Effet |
| --- | --- | --- |
| `mode` | `"observe"` | Enregistre le résultat. Seul `"automatic"` autorise une demande de fusion. |
| `allowTestsAndRenames` | `false` | Utilise `true` pour les PR limitées aux [tests admissibles et renommages à contenu identique](merge.md). |
| `humanReviewPaths` | `[]` | Les chemins exacts du dépôt et les dossiers terminés par `/` exigent toujours une revue humaine. |

### Demander une fusion

1. Enregistre une revue HTML réussie avec une preuve `mergeProof` comme `{"scopePaths":["tests/cart.test.ts"],"outsideScope":[],"unverified":[]}`. Indique les deux chemins pour un renommage, les écarts de périmètre et ce qui reste à vérifier. Kiros compare les chemins au diff. Les modifications de fichiers de test existants reconnus, y compris les déplacements qui changent leur découverte, demandent une revue humaine.
2. Suis la CI, puis appelle `result.merge` avec le numéro de PR et la méthode `merge`, `squash` ou `rebase`. La PR doit correspondre au dépôt, au commit revu et à la branche cible. Résous les décisions et obtiens les revues requises. Le compte utilisé pour fusionner doit respecter les protections du dépôt.
3. Kiros réévalue le diff face à la cible GitHub. Le commit de la cible doit être dans l’historique du candidat. GitHub doit indiquer que la PR est prête et que ses checks passent.

En mode observation, Kiros consigne `would-merge`. Seul le mode `automatic` envoie la demande de fusion. Les autres statuts comprennent `human-review`, `blocked`, `merged`, `already-merged`, `merge-unconfirmed` et `interrupted`. `result.mergeHistory` renvoie la politique appliquée, la PR, le SHA vérifié, la décision et ses suites.

Kiros demande une fusion immédiate et relit la cible juste avant. L’API GitHub verrouille le SHA de la tête. Une règle de branche à jour protège contre une avancée de la cible pendant l’appel final. Traite les files de fusion et les états ambigus manuellement.

## Règles privées

La base Kiros du clone stocke les règles privées, y compris celles adoptées depuis l’Inbox. Kiros utilise les règles en vigueur quand il prépare un objectif. Les objectifs dont les pratiques sont déjà enregistrées les conservent. `project.inspect` renvoie les textes actuels dans `privateGuidance`.

Fournis `id` et `revision` comme entiers JSON. Utilise la révision renvoyée par la liste, l’ajout ou la modification. Une modification ou une suppression échoue si la révision a changé. Le texte doit rester non vide après retrait des espaces en début et en fin. La modification échoue si une autre règle a déjà le même texte.

## Lire la file et ses étapes

`objective.list` renvoie un tableau dans l’ordre de création. Chaque ligne contient `id`, `title`, `intent`, `source`, `requestedDeliverables`, `deliverables`, `delivery`, `status`, `phase`, `blockedBy` et `progress`. Avec un plan, `progress` compte les étapes terminées et le total dans `{done, total}`. Avant la planification, il vaut `null`.

Passe le booléen JSON `true` pour obtenir deux champs supplémentaires. Si tu omets `includeSteps` ou passes `false`, la réponse omet ces deux champs.

```json
{"method":"objective.list","params":{"includeSteps":true}}
```

| Champ | Valeurs |
| --- | --- |
| `steps` | Tableau de `{title, state}` dans l’ordre du plan, ou `[]` sans étapes. Les états sont `ready` (disponible), `running` (en cours), `waiting` (prérequis en attente), `blocked` (décision en attente) et `done` (terminée). Utilise `objective.get` pour lire les identifiants, les prérequis et les preuves. |
| `ownerRuntime` | `"codex"`, `"claude"` ou `null` si aucun propriétaire n’est enregistré. |

Le champ `status` d’un objectif vaut `queued`, `active`, `ready`, `needs_attention`, `stopped` ou `done`. Une livraison réussie donne le statut `ready` (**In review** dans le client web). Le champ `phase` précise l’avancement. Il peut aussi valoir `waiting` si l’objectif est bloqué, `routing` si un suivi attend son playbook, ou `framing` ou `executing` pendant le travail.

### État de la pull request

`objective.list` et `objective.get` incluent `pullRequest` à côté des champs du cycle de vie. La valeur vient de la dernière revue qui prévoit une PR ou en possède une. Une revue plus récente qui attend sa publication prend le dessus sur une ancienne publication. Une revue avec un rapport seul laisse la dernière PR visible. Chaque version dans `objective.get.results` et dans `result.get` a sa propre valeur `pullRequest`.

| Valeur | Signification |
| --- | --- |
| `null` | Aucune PR pour cet objectif ou cette revue. |
| `{state: "unpublished", review}` | Le livrable PR attend sa publication. `review` vaut le numéro de la revue ou `null` avant la première revue avec une PR. |
| `{state, review, url, reason, checkedAt, stale}` | Une PR publiée. `state` vaut `open`, `merged`, `closed` pour une fermeture sans fusion ou `unknown`. `review` vaut le numéro de la revue. |

Pour une PR ouverte, `reason` vaut `draft`, `ci`, `review`, `conflicts`, `behind`, `blocked` ou `null`. Le motif CI reflète les contrôles GitHub en attente ou en échec, y compris les contrôles facultatifs. `checkedAt` indique l’heure de la dernière vérification GitHub réussie au format ISO 8601, ou `null` avant la première observation. Une observation devient `stale` après cinq minutes sans vérification réussie. Une fusion confirmée reste valable.

`kiros web` et `kiros serve` actualisent les PR en arrière-plan avec le profil `gh` actif. Ils sollicitent GitHub au plus une fois par minute pour chaque URL. L’API rend immédiatement l’observation enregistrée dans le clone. `kiros api` lit la même observation, y compris quand GitHub est indisponible.

## Arrêter ou supprimer un objectif

Envoie `{"method":"objective.stop","params":{"id":"exports"}}` pour arrêter un objectif en file, actif ou en revue. Kiros ferme les sessions Herdr des agents principaux qu’il a lancés. Les workers rattachés séparément continuent de tourner. L’objectif arrêté reste consultable. Pour le reprendre, l’opérateur doit d’abord le remettre en file. Kiros refuse toute nouvelle publication. Un push Git ou une publication de PR déjà en cours peut aboutir.

Pour corriger un arrêt par erreur, envoie `{"method":"objective.requeue","params":{"id":"exports","previous":"stopped","reason":"J’ai arrêté le mauvais objectif","confirm":true}}`. Utilise `"previous":"active"` si l’agent a quitté la session alors que l’objectif était actif. Kiros vérifie le statut actuel et exige un motif. Il refuse la remise en file si un lancement ou une revue indépendante est en cours, si un agent travaille encore ou si son absence reste incertaine. C’est le cas d’une copie de travail ouverte manuellement sans agent suivi par Kiros. Herdr doit confirmer la fin des sessions de l’agent principal, des workers rattachés et de leurs terminaux enfants.

Kiros inscrit le motif et l’ancien statut dans l’historique. Il garde la copie de travail, le plan, les décisions, les dépendances et les revues. La remise en file annule tout lancement en attente. Pour reprendre le travail, utilise `objective.run` ou `objective.start`. Les contrôles habituels restent en place.

Envoie `{"method":"objective.delete","params":{"id":"exports"}}` pour retirer l’objectif de la file et rendre sa fiche et ses revues inaccessibles. Arrête d’abord un objectif actif ou en revue. Kiros refuse la suppression si un autre objectif visible utilise cet identifiant comme source ou prérequis. Kiros marque l’enregistrement comme supprimé et réserve son identifiant. La copie de travail Git et ses fichiers restent sur disque. Répéter une suppression réussie renvoie le même résultat.

## Accepter une revue

Lis la revue enregistrée avec `result.get`, en passant son `number`. Quand l’opérateur accepte cette version, envoie le même numéro dans `review`. Si tu viens de lire la revue 12 de l’objectif `exports`, la requête est la suivante.

```json
{"method":"objective.complete","params":{"id":"exports","review":12}}
```

La commande équivalente est `kiros complete exports 12`. Le numéro doit être un entier JSON positif qui désigne la dernière revue enregistrée de cet objectif. La première acceptation exige le statut `ready`, le commit vérifié à HEAD dans la copie de travail, un plan terminé s’il existe et des décisions résolues. Si une revue plus récente existe, lis-la et demande à l’opérateur d’accepter explicitement cette version.

En cas de succès, `status` et `phase` valent `done`. Répéter la même acceptation tant que l’objectif est terminé renvoie le même état. Kiros inscrit une seule note d’acceptation. La revue et le patch restent consultables. L’acceptation est indépendante de la publication d’une PR et du merge. Une dépendance `ready` vérifie toujours la copie de travail. Une dépendance `integrated` vérifie aussi la présence du commit dans l’historique Git.

## Suivre une réponse à une revue

Pour demander une suite, envoie `{"method":"objective.followUp","params":{"id":"exports","review":12,"text":"Montre le résultat avec un CSV vide."}}`. Remplace `12` par le `number` de la dernière revue. Chaque revue accepte une demande de suite. Répéter le même texte réutilise la demande enregistrée.

Dans la réponse à `objective.get`, l’objet `followUp` permet de suivre le travail.

- Une nouvelle demande de suivi repasse `status` à `active`. La phase devient `routing` tant que le suivi attend son playbook et qu’aucun blocage ne s’applique. L’ancienne acceptation ne peut plus clore le travail rouvert.
- `dispatch` indique si le propriétaire a reçu la demande. Pour `pending`, renvoie le même texte quand le propriétaire est disponible. Pour `unconfirmed`, consulte le terminal avant toute autre action. Pour `sent`, suis l’avancement avec `objective.get`. Une autre demande sur une revue déjà suivie est refusée.
- `previousPlaybook` rappelle le choix précédent. Le worker publie son nouveau choix avec `objective.plan`, en passant `playbook` et `followUpOf: 12`. Le champ `followUp.playbook` contient alors le nom retenu, même si le routeur a choisi le même.
- `answer` contient le numéro de la première revue livrée en réponse. Passe ce numéro à `result.get` pour la lire. Son champ `followUpOf` renvoie à la revue 12.

## API HTTP du navigateur

`kiros web` sert la factory à l’adresse de boucle locale affichée au démarrage. Son point d’entrée `POST /p/<id>/api` accepte les méthodes et les paramètres ci-dessous. Pour accéder à toutes les méthodes du moteur, utilise `kiros api` ou le socket Unix de `kiros serve`.

Le chemin `GET /projects` renvoie les noms et identifiants des dépôts enregistrés sur ce port. Utilise le préfixe `/p/<id>/` pour les requêtes du projet, y compris les pièces jointes et le terminal.

| Méthode | Paramètres (optionnels entre crochets) |
| --- | --- |
| `request.submit` | id, text, [attachments], [requirements], [decisions], [fileIds] |
| `request.list` | — |
| `request.get` | id |
| `request.launch` | id, [runtime], [authorizeWork] |
| `initiative.propose` | id, request, [requestRevision], revision, graph |
| `initiative.begin` | id, revision, [evidence], [runtime], [authorizeMembers], [authorizeReviews], [authorizeQa], [qaCommands] |
| `initiative.list` | — |
| `initiative.get` | id |
| `initiative.events` | id, [after] |
| `initiative.qa` | id, revision |
| `initiative.correct` | id, member, attempt, correction, [launch], [fileIds] |
| `dispatch.status` | — |
| `dispatch.configure` | total, review, previous |
| `review.configure` | initiatives, allPullRequests, previous |
| `review.launch` | id, result, [runtime], [authorizeCorrection] |
| `review.status` | id, result |
| `review.list` | id |
| `review.respond` | id, result, response |
| `review.arbitrate` | id, result, arbitration, [fileIds] |
| `review.correct` | id, result, correction, [fileIds] |
| `review.resume` | id |
| `feedback.list` | id |
| `feedback.save` | id, result, revision, answered, changes, later, [fileIds] |
| `feedback.submit` | id, result, revision |
| `web.overview` | Aucun |
| `web.projectRules` | None |
| `project.setRiskPolicy` | `previous`, `policy` |
| `web.saveProjectInstructions` | `instructions`, `previous` |
| `web.readProjectGuide` | `path` |
| `web.saveProjectGuide` | `path`, `body`, `revision` |
| `web.workers` | `id` |
| `web.workerScreen` | `id`, `session` |
| `web.openWorker` | `id`, `session` |
| `objective.get` | `id` |
| `objective.add` | `intent`, [`id`], [`deliverables`], [`waitsFor`], [fileIds] |
| `objective.dependencies` | `id`, `waitsFor`, [`previous`] |
| `web.waitForInput` | `id`, `key`, `text` |
| `web.clarify` | `id`, `owner`, `question`, `history`, [`ref`, `revision`] |
| `objective.run` | `id`, [`runtime`] |
| `objective.stop` | `id` |
| `objective.requeue` | `id`, `previous`, `reason`, `confirm` |
| `objective.delete` | `id` |
| `objective.context` | `id`, `text`, [fileIds] |
| `objective.complete` | `id`, `review` |
| `objective.followUp` | `id`, `review`, `text`, [fileIds] |
| `result.get` | `id`, [`number`] |
| `inbox.resolve` | `ref`, `answer`, [`custom`], [`revision`], [`outcome`], [`commit`], [fileIds] |
| `decision.renew` | `ref`, `revision`, [`expiresAt`] |

`web.overview` renvoie le nom du projet et quatre tableaux. `objectives` contient les étapes, les prérequis et leurs preuves. `items` regroupe les entrées sans réponse. `requests` relie le texte d’origine au travail admis. `plans` indique les affectations proposées, actives ou remplacées et le verdict sur la branche cible (`verified`, `failed` ou `null`). Le navigateur relie ces données par identifiant. Utilise `request.get` et `initiative.get` pour lire le détail.

`web.waitForInput` crée une décision bloquante. `web.clarify` renvoie `{answer}` depuis une copie temporaire de la session de l’agent principal. Utilise son jeton `owner.token` comme paramètre `owner`, et `[]` puis les dix derniers messages alternés comme `history`. Pour une décision, indique sa référence et sa révision. Si l’agent ou la décision change, rouvre la conversation. Le serveur refuse une modification des prérequis si `previous` diffère de la liste courante. `done` attend l’acceptation humaine, `merged` la fusion de la PR de la dernière revue vérifiée.

Dans le navigateur, `result.get` ajoute `reviewHtml` et `deliverables[].bodyHtml` pour le rendu Markdown. Si la revue contient un document HTML, la réponse fournit `htmlPath` à la place du champ `html` brut. `GET /p/<id>/review?objective=ID&number=REVUE` sert le document de cette version. Ajoute `&download=1` pour le télécharger comme fichier HTML. Le serveur web isole le document et bloque les scripts ainsi que le chargement de ressources réseau.

`web.projectRules` renvoie `instructions`, `storage`, `guides` et `privateGuidance` pour l’écran des réglages. `web.saveProjectInstructions` enregistre les instructions via `project.configure` et échoue si `previous` ne correspond plus au texte stocké. `web.readProjectGuide` et `web.saveProjectGuide` lisent et écrivent un guide Markdown de `.kiros/`, et `revision` refuse un enregistrement par-dessus une modification plus récente. Chaque enregistrement renvoie `{saved: true}`.

Les trois méthodes de session sont propres au serveur web. `web.workers` renvoie `{sessions, available}`. Chaque session indique `key`, `name`, `role`, `provider`, `address`, `status` et `terminal`. Pour une session dont `terminal` vaut `true`, transmets sa `key` comme paramètre `session`. `web.workerScreen` renvoie `{text, status}` pour un aperçu en lecture seule. `web.openWorker` place le terminal existant au premier plan dans Herdr et renvoie `{opened: true}`. Le serveur vérifie à chaque appel que le terminal appartient toujours à l’objectif.

Envoie un objet JSON avec `method` et, si nécessaire, un objet `params`. Le corps est limité à 1 Mio. Le serveur exige son propre hôte et sa propre origine. Il accepte `Sec-Fetch-Site` si l’en-tête est absent ou vaut `same-origin`. Il renvoie 403 si l’hôte ou l’origine diffère, 405 pour une autre méthode HTTP sur `/p/<id>/api` et 415 pour un type de contenu autre que `application/json`. Une méthode API inconnue, un paramètre supplémentaire ou une erreur du moteur donnent un statut 400 avec le message dans le champ JSON `error`. [Interroger le client web intégré](build.md#interroger-le-client-web-integre)

## Coordination

| Méthode | Paramètres | Résultat |
| --- | --- | --- |
| `codexModel.get` | [id] | [`kiros codex-model show [ID]`](cli.md#codex) → `{model, source}` |
| `codexModel.set` | model, [id] | `kiros codex-model set MODEL [ID]` · `model: null` → `kiros codex-model reset [ID]` |
| `objective.run` | id, [runtime] | Lance ou retrouve le terminal principal. Runtime vaut codex ou claude. |
| `objective.handoff` | id, from, runtime, checkpoint | Passe le token du propriétaire actuel dans from. Enregistre la synthèse et change de session. |
| `objective.followUp` | id, review, text, [fileIds] | Rouvre la dernière version, transmet la demande au routeur et renvoie le statut d’envoi. |
| `objective.plan` | id, [followUpOf], [playbook], [title], [requestedDeliverables], [deliverables], [steps], [revision] | Envoie le titre court avec les premières étapes. Omettre le titre lors des révisions conserve sa valeur. |
| `step.start` | id, step | Démarre une étape disponible. Plusieurs étapes indépendantes peuvent avancer ensemble. |
| `step.done` | id, step, evidence | Termine une étape en cours avec sa preuve. |
| `objective.dependencies` | id, waitsFor, [previous] | Remplace les prérequis avant le démarrage. |
| `objective.gate` | id, [step] | Renvoie open, reasons, waitsFor et proofs. |
| `objective.signal` | id, name, evidence | Enregistre un jalon nommé et sa preuve. |
| `objective.context` | id, text, [notify], [priority], [key], [fileIds] | Ajoute du contexte pour les workers. |
| `worker.attach` | id, name, provider, address | Relie un terminal, une URL ou une référence personnalisée. |
| `worker.detach` | id, name | Retire le lien vers le worker. |
| `decision.ask` | id, text, [key], [category], [priority], [evidence], [recommendation], [blocks], [owner], [options], [expiresAt], [cause], [practice] | Ouvre une décision ou enregistre une recommandation de routine autorisée. Une question non critique exige la trace des recherches. |
| `improvement.propose` | id, text, [key], [evidence] | Soumet une pratique dans l’inbox. |
| `inbox.list` | [scope] | Liste les éléments ouverts et les dépôts inaccessibles. all agrège les dépôts locaux. |
| `decision.renew` | ref, revision, [expiresAt] | Rouvre une question refusée ou expirée sur décision humaine. |
| `improvement.metrics` | — | Propositions, objectifs concernés et taux avant/après adoption par cause et playbook. |
| `inbox.resolve` | ref, answer, [custom], [outcome], [revision], [commit], [fileIds] | Enregistre la réponse. Pour une décision humaine, `notification.state` indique `sent`, `no_owner`, `unavailable` (réessaie la même réponse) ou `unconfirmed` (vérifie le terminal). |

Pour répondre à une décision avec tes propres mots, envoie `inbox.resolve` avec `custom: true`, le texte dans `answer` et la révision courante. Sans ce paramètre, une décision avec des options attend l’une des réponses proposées. Pour maintenir le blocage, envoie `outcome: "rejected"` avec le motif dans `answer`. `objective.context` ajoute une note et laisse la décision ouverte.

Dans `waitsFor`, utilise un ID pour attendre un résultat vérifié, ou un objet `{"id":"api","when":"integrated"}`. Un jalon utilise `"when":"signal:contrat"`. Les priorités sont `routine`, `normal` et `critical`. Réutilise la même `key` pour réessayer un envoi dans l’inbox. Les clients du socket sont de confiance et peuvent consulter l’inbox locale multi-dépôts. [Piloter un objectif](coordination.md)

Chaque étape a un identifiant stable, un titre et des prérequis facultatifs, par exemple `{"id":"tests","title":"Tester les permissions","after":["routes"]}`. Pour réviser le plan, passe sa `revision` courante et la liste complète. `objective.get` renvoie `phase` et `plan`, avec état, décisions et preuve de chaque étape. Dans `decision.ask`, `blocks:["routes"]` vise cette étape et ses dépendants. Omettre `blocks` suspend tout l’objectif. La réponse lève uniquement la décision correspondante.

Une question identique réutilise sa référence. Utilise une clé stable si tu dois distinguer deux demandes. `options` est une liste de réponses, `owner` identifie le décideur dans ce client local de confiance et `expiresAt` est une date ISO avec fuseau horaire. Pour refuser, envoie `outcome:"rejected"` et le motif dans `answer`. Une question refusée ou expirée continue à bloquer le travail. Après renouvellement, la prochaine réponse doit inclure la nouvelle révision.

`objective.list` et `objective.get` renvoient le libellé dans `title` et la demande complète dans `intent`. Sans titre publié, le libellé reprend la première ligne de la demande.

## Orchestration

`fileIds` accepte les identifiants de fichiers déjà téléversés dans Web pour ce projet. `request.submit` conserve aussi `attachments`, sa liste historique de références textuelles, ainsi que `requirements` et `decisions`. La réponse de qualification peut fournir les listes `route.requirements` et `route.decisions` extraites du texte original. Les repères `[attachment:<id>]` conservent la position des fichiers dans le texte. Les manifestes locaux signalent les fichiers indisponibles.

| Méthode | Paramètres | Résultat |
| --- | --- | --- |
| `request.submit` | id, text, [attachments], [requirements], [decisions], [fileIds] | Conserve le texte et les listes de références, exigences et décisions déjà prises. |
| `request.list` | — | Liste les demandes et sessions de triage. |
| `request.get` | id | Lit la demande et la révision de son orientation. |
| `request.launch` | id, [runtime], [authorizeWork] | Lance le triage. Peut autoriser un responsable pour une demande simple. |
| `request.completeTriage` | id, revision, route, [graph] | Terminal affecté uniquement. Enregistre le diagnostic et ses preuves, admet un objectif ou propose un graphe. |
| `request.route` | id, revision, route | Enregistre le diagnostic sans lancer le travail. |
| `request.admit` | id, revision | Met en file l’objectif unique si la demande peut être exécutée. |
| `initiative.propose` | id, request, [requestRevision], revision, graph | Enregistre une proposition. À la création, indique la révision de la demande et zéro pour le graphe. |
| `initiative.approve` | id, revision, evidence | Approuve le graphe exact et met les affectations concernées en file. |
| `initiative.begin` | id, revision, [evidence], [runtime], [authorizeMembers], [authorizeReviews], [authorizeQa], [qaCommands] | Approuve avec justification ou reprend la coordination. Les rôles ont des autorisations distinctes. La QA exige la liste exacte des commandes. |
| `initiative.list` | — | Liste les chantiers et révisions. |
| `initiative.get` | id | Lit les membres, le coordinateur, les autorisations, le plan de QA et les essais. |
| `initiative.events` | id, [after] | Renvoie jusqu’à 100 événements après le curseur numérique. |
| `initiative.advance` | id, revision, [cursor] | Coordinateur affecté uniquement. Réévalue le travail admissible et conserve la progression. |
| `initiative.qaAuthorize` | id, revision, commands | Autorise les contrôles exacts de qaPlan.commands sur la cible. |
| `initiative.qa` | id, revision | Vérifie le commit intégré sur la cible avec les contrôles approuvés. |
| `initiative.qaStatus` | id | Lit les essais et l’état de clôture actuel. |
| `initiative.correct` | id, member, attempt, correction, [launch], [fileIds] | Demande une correction ciblée après un échec. |
| `dispatch.status` | — | Lit la capacité, la file et les motifs d’attente. |
| `dispatch.configure` | total, review, previous | Modifie la capacité et la réserve de revue si les anciennes valeurs correspondent. |
| `dispatch.enqueue` | id, [runtime], [mode] | Met en file en mode manual ou unattended. Le lancement sans supervision exige une protection confirmée contre les dépassements. |
| `dispatch.run` | [id] | Lance un ticket manuel admissible. |
| `dispatch.reconcile` | — | Reprend les lancements autorisés dans la limite des places disponibles. |
| `review.policy` | — | Lit la politique de revue indépendante. |
| `review.configure` | initiatives, allPullRequests, previous | Deux booléens permettent d’exiger une revue indépendante pour les objectifs d’un chantier ou pour toutes les PR. |
| `review.assign` | id, result, reviewer, [previous], [evidence] | Affecte un terminal Herdr indépendant existant. |
| `review.launch` | id, result, [runtime], [authorizeCorrection] | Lance un reviewer dédié au résultat enregistré. |
| `review.checkout` | id, result | Ouvre le commit à relire depuis le terminal affecté. |
| `review.status` | id, result | Consulte la revue requise et la session en cours. |
| `review.submit` | id, result, digest, verdict, evidence, [findings] | Soumet pass ou changes depuis le terminal affecté. Chaque remarque contient severity, text et evidence. |
| `review.list` | id | Lit les tours de revue, remarques et réponses. |
| `review.respond` | id, result, response | Enregistre la réponse du responsable. |
| `review.arbitrate` | id, result, arbitration, [fileIds] | Enregistre la décision humaine sur une contestation. |
| `review.correct` | id, result, correction, [fileIds] | Enregistre le périmètre de la correction. |
| `review.resume` | id | Transmet la correction en attente. |
| `feedback.get` | id, result | Lit les retours privés sur une révision. |
| `feedback.list` | id | Lit l’historique des retours privés. |
| `feedback.save` | id, result, revision, answered, changes, later, [fileIds] | Enregistre un brouillon modifiable. |
| `feedback.submit` | id, result, revision | Envoie une seule fois le brouillon. Seules les modifications demandées partent au responsable. |

Chaque route contient `kind`, `rationale` et la liste `evidence`. Utilise `available` avec `demonstration`, `existing` avec `objective`, `reproduced` avec `scenario` et `regressionCheck`, ou `unreproduced` avec `report`. Utilise `decision` avec `question` et `options`, `prototype` avec `question`, `objective` avec `acceptance`, ou `initiative` avec `proposal`.

Un graphe contient `title`, `coordinator`, `target` et `members`. Chaque membre contient `key`, `intent`, `acceptance` et éventuellement `waitsFor`. Les dépendances désignent les membres par leur clé. Choisis `done` pour attendre une acceptation explicite. Choisis `integrated` pour attendre le commit vérifié dans l’historique de départ.
Chaque membre peut inclure un contrôle cible `check`. Décris les scénarios combinés dans `scenarios` avec `criterion`, `expected`, `command` et éventuellement `member`. Couvre chaque exigence explicite. Vérifie les commandes du projet et des scénarios dans `qaPlan` avant autorisation. Un nouveau graphe ou une modification des commandes demande une nouvelle autorisation. Consulte le [guide d’orchestration](orchestration.md).
