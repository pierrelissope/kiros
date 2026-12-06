# Kiros au quotidien { #operating-kiros }

Tu as ton premier patch ? Voilà les commandes du quotidien pour lancer un worker, voir ce qu’un run a fait, livrer et reprendre si ton terminal se ferme.

## Installe Kiros et choisis ton mode de travail { #install-and-choose-a-working-mode }

Une release fournit un wheel Python et des binaires autonomes pour macOS arm64 et Linux amd64. Git doit être dans le PATH. Utilise un environnement virtuel pour une installation depuis les sources. Le [premier run hors ligne](getting-started.md#try-it-without-a-model-account) utilise un worker déterministe et demande Python 3 et Git. L’adaptateur de commande accepte aussi un exécutable déjà installé.

Lance le setup depuis le repo où Kiros va travailler. Explique le projet au skill de setup comme tu l’expliquerais à un collègue. Pour mettre le skill là où ton client le trouve, choisis une destination autorisée et lance la commande correspondante.

```sh
kiros skill kiros-setup --output "$HOME/.agents/skills/kiros-setup/SKILL.md"
kiros skill kiros-setup --output "$HOME/.claude/skills/kiros-setup/SKILL.md"
```

Avec une CLI compatible, le skill demande jusqu’où l’agent peut aller, quel runtime utiliser et où garder l’état partagé. Pour un setup sans interaction, mets les réponses dans un fichier JSON.

```json
{"state":"local","workspace_id":"engineering","repository_id":"reports","runtimes":["codex","claude"],"default_runtime":"codex","delivery_ceiling":"patch","improvement_scope":"repository"}
```

```sh
kiros setup plan --choices choices.json
```

Relis le plan, puis copie la commande d’application complète qu’il affiche. Ajoute `--json` au plan pour les détails et les diffs. Dans un script, lis le champ `plan` de ce JSON et passe-le à `kiros setup apply --plan`. Les fichiers personnalisés peuvent demander une adoption explicite. Si l’application s’interrompt, relance-la avec le même digest ou passe ce digest à `kiros setup abort --plan`. Kiros admet les runs une fois la configuration complète installée. Commit les fichiers selon le workflow du repo. `kiros setup remove` prévisualise la désinstallation. Ajoute `--apply` pour retirer les fichiers générés et restaurer les originaux.

Après application, lance `kiros registry info` pour voir le binding et `kiros doctor` pour voir ce qui est prêt.

Définis `KIROS_HOME` pour choisir un emplacement privé pour le registry. Sur macOS, le défaut est le dossier utilisateur `Library/Application Support/Kiros`. Sur Linux, c’est le dossier `kiros` sous `XDG_STATE_HOME` ou `~/.local/state`. Le chemin affiché par `registry info` contient la base SQLite qui fait autorité, les entrées admises, les procédures conservées, le journal du setup et la configuration administrative. Tu peux relier un clone propre à un registry local existant avec `registry link ORIGINAL_STATE_ROOT`, puis `--apply` après avoir inspecté le binding.

## Lance un run et inspecte-le { #dispatch-and-inspect }

```sh
kiros submit 'Return an integer row_count with --json' \
  --scope 'Report CLI JSON' --accept 'cli-contract=row_count is an integer' \
  --preserve 'Keep the existing text output' --key report-cli-17
kiros playbooks --runtime codex
kiros start OBJECTIVE_ID --runtime codex --allow-unpriced --key dispatch-report-cli-17 \
  --playbook pstack/bug-fix --playbook-reason 'The JSON CLI returns a string count'
kiros worker once --runtime codex
kiros review RUN_ID
kiros inbox
kiros run get --params '{"run_id":"RUN_ID"}'
kiros state list --params '{"run_id":"RUN_ID","resource":"evidence"}'
kiros evidence get --params '{"evidence_id":"EVIDENCE_ID"}'
kiros patch RUN_ID --preview
kiros patch RUN_ID --output fix.patch
```

Pour une draft PR, soumets avec `--ceiling pull_request` et démarre avec `--target main`. Une fois le worker terminé, prévisualise avec `kiros ship RUN_ID pull_request --preview`, puis demande la draft avec `kiros ship RUN_ID pull_request --key RELEASE_KEY`. Le control plane lie la baseline admise à la révision candidate et sélectionne les preuves à jour. Ajoute `--decision ID` pour chaque approbation requise. Le reçu contient l’URL du fournisseur après le succès. Une réservation en mode hébergé est asynchrone. Suis-la avec `kiros review RUN_ID`. Pour un merge encadré, utilise `kiros ship RUN_ID merge` sur un run admis pour le merge.

Pour une release, soumets avec `--ceiling deploy` et démarre avec `--environment staging`. Utilise `kiros ship RUN_ID deploy --release-digest SHA256 --from-deployment CURRENT_ID --preview` pour inspecter la transition. Oublie l’ID de déploiement précédent s’il s’agit du premier. Retire `--preview` pour lancer l’action. Un rollback passe le digest déployé précédemment et l’ID du déploiement actuel à `kiros ship RUN_ID rollback`. Chaque commande suit la politique de release et le fournisseur enrôlés.

La carte de review montre la révision admise, le résultat attendu, ce qui a été observé, les commandes de replay, les artefacts et les reçus du fournisseur. `kiros inbox` affiche la question, l’ID et la version de la décision. Réponds avec `kiros decide ID --version N --answer approve --reason 'Observed the required outcome'` ou passe `reject`. Kiros conserve la raison et l’identité de l’acteur dans son scope.

Tu peux lier un critère nommé à un check. Un simple `--accept 'description'` reçoit un ID généré. Pour chaque obligation, regarde la définition du check, son émetteur et la révision qu’il couvre. Un patch peut contenir du travail encore en cours si le profil autorise cet arrêt. Si le patch doit passer un check avant publication, exige un check assigné, indépendant ou protégé dans les règles d’action. L’évaluateur examine l’ensemble des preuves. Il repère les preuves manquantes, obsolètes, contradictoires ou révoquées avant une livraison encadrée. Le format d’observation optionnel conserve l’échec attendu et le contrôle positif d’une révision à l’autre. [Observations des checks](check-observations.md)

Un worker Codex ou Claude Code normal utilise la session CLI configurée. En mode observé, il tourne avec les droits OS de cet utilisateur. Tu peux passer une commande locale de confiance après `--` : elle reçoit le brief structuré sur stdin. Le mode hors ligne `--mediated` isole la commande et les checks, filtre l’environnement et coupe le réseau. Le worker teste les protections de l’OS avant de prendre un lease. Une commande ou un vérificateur hors ligne peut utiliser ce mode. Un modèle distant demande un runtime séparé avec un accès autorisé au modèle. [Contrat du host](host-conformance.md)

`worker start --runtime codex` démarre un worker détaché pour ce checkout. `worker status --runtime codex` te montre son instance. `worker stop --runtime codex` le laisse finir son job actuel avant de l’arrêter. Lance `worker loop` au premier plan sous un service manager. Utilise `--kind verify` pour un vérificateur dédié. Une attestation indépendante demande une identité de service séparée, les capabilities d’émetteur enrôlées et le check dans son environnement exact.

`--allow-unpriced` rend un worker sur abonnement éligible sans tarification à l’usage, dans les limites configurées. Pour appliquer un plafond fini, enregistre un devis borné dans le fichier privé `worker-grants.json` du host. Chaque identité liste ses runtimes, ses types de travail et ses capabilities. Le champ entier optionnel `reservation_microusd` est le coût maximum applicable à la tentative. Enregistre zéro uniquement pour du travail que l’opérateur peut garantir gratuit. Si le prix est inconnu, garde-le inconnu.

### Découpe un plan en unités dépendantes { #turn-a-plan-into-dependent-work }

Lance un run de planification avec `--mode investigate --playbook pstack/multi-phase-plan`. Sa review pointe vers le plan. Affine le scope et les critères avant de commencer l’implémentation. Pour une seule livraison, enregistre les unités convenues dans un tableau JSON et passe-le à `kiros start OBJECTIVE_ID --units units.json`. Le registry valide le graphe avant qu’un worker puisse prendre une unité. Un client hébergé a besoin de `run.plan` en plus de `run.start`.

Utilise une unité `investigate` pour répondre à une question, une unité `implement` pour modifier la révision candidate et des unités `verify` ou `review` pour les checks. Mets les IDs prérequis dans `depends_on`, les critères de l’objectif dans `criterion_ids` et les capabilities attendues dans `required_capabilities`. Le worker reçoit son unité et les résumés de ses dépendances terminées. Les investigations peuvent tourner en parallèle. L’implémentation prend un seul slot d’écriture par run pour que chaque changement parte de la révision actuelle. Pour des PRs indépendantes et leurs reçus de merge distincts, utilise une [campagne](../../examples/campaign/README.md).

## Lance un service partagé { #run-a-shared-service }

<a id="recover-a-delivery-after-a-controller-restart"></a>

Pour un setup d’équipe, lis [Lancer un service Kiros partagé](shared-service.md). Le guide couvre aussi [la reprise des livraisons après un restart](shared-service.md#recover-a-delivery-after-a-controller-restart).

## Reprends, améliore et étends Kiros { #recover-improve-and-extend }

- Lance `kiros registry export backup.zip` sur le host qui fait autorité. Vérifie `registry restore backup.zip` dans un binding neuf, puis applique avec `--apply`. Un contrôleur restauré démarre en pause. Réenrôle les identifiants gérés par l’opérateur et les mappings fournisseur avant `registry resume`. Un effet fournisseur incertain doit être réconcilié. `registry maintain` récupère les octets d’artefacts éligibles et garde les traces d’audit.
- Importe un journal JSONL Objectives avec `registry import-objectives FILE --source REGISTRY --objective LEGACY_ID`. Inspecte le total et les conflits avant `--apply`. Lis la séquence d’événements originale avec `registry history --source REGISTRY --objective LEGACY_ID`. Le texte historique garde sa source et ne donne aucun droit de livraison.
- Appelle chaque méthode du protocole via `kiros NOUN VERB --params @params.json`. Passe `--key KEY` pour une mutation rejouable et `--version N` quand le schéma demande une précondition. Un client indépendant peut envoyer une requête complète à `kiros rpc`. Le même reçu reste disponible si la réponse se perd. [Protocole d’intégration](integration-contract.md)
- Un adaptateur d’intake peut classer une conversation, demander une précision ou lancer un objectif structuré. Un groupe de frictions peut devenir un objectif d’amélioration séparé avec une décision d’adoption revue. [Exemples d’intake et d’adoption](../../examples/intake/README.md)
- Une campagne regroupe des objectifs enfants indépendants et avance selon leurs reçus réels de destination. Les commandes d’évaluation comparent les essais par paires et prennent en compte les coûts inconnus et le suivi. [Exemples de campagne et d’évaluation](../../examples/campaign/README.md)
- Avec SQLite, l’installation a un host qui fait autorité. PostgreSQL permet à plusieurs contrôleurs actifs de partager le même registry transactionnel et le ledger des fournisseurs. Fournis les mêmes fichiers protégés et objets Git aux hosts. Enrôle un pool de workspace pour répartir les slots de workers entre les repos. [Opérations PostgreSQL](postgresql.md) · [Pools de workspace](workspace-pools.md)

Une soumission d’objet Git peut pointer vers la baseline admise, un commit joignable depuis une branche ou un tag du repo, ou du matériel déjà lisible sur ce run. Soumets un commit détaché et encore privé avec un bundle Git limité au run. Garde les refs de révisions candidates privées dans le namespace Kiros.

## Vérifie l’installation { #installation-qualification }

Lance `python contracts/check-package.py` pour les contrats publics et les hashes upstream. Lance `python -m unittest discover -s tests -v` pour le registry, les workers, les politiques, le mode hébergé, la reprise, les campagnes et la CLI. Builde le wheel avec `python -m build --wheel --outdir dist`. Les deux builders de release lancent `scripts/build-release.sh PATH_TO_WHEEL OUTPUT_DIRECTORY`, puis `python scripts/smoke-release.py PATH_TO_BINARY` sur le vrai binaire.

Le worker Linux a besoin de bubblewrap et d’un kernel qui lui permet de créer son namespace d’isolation en mode médié. Certains runtimes de conteneurs refusent l’opération. Kiros le teste avant de prendre du travail. macOS utilise le sandbox de la plateforme. La matrice CI builde sur les architectures de runners documentées par GitHub. [Référence des runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)

Le registrar, le RPC public, le fournisseur Git et l’environnement de release contrôlé peuvent être qualifiés avec des identités jetables. Une validation en production couvre la CI déclenchée par une draft PR, le merge conditionnel sur une branche protégée enrôlée, l’accès aux comptes de modèles et le mapping des rôles de l’organisation. Le choix de la licence open source du code Kiros revient au owner avant distribution publique. [Scénarios de qualification des hosts](host-conformance.md)
