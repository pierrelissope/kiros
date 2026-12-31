# CLI de la factory

Lance Kiros depuis le dépôt du projet ou utilise `kiros -C CHEMIN COMMANDE` depuis un autre dossier. Dans les commandes ci-dessous, `ID` est l’identifiant affiché par `kiros list`. `REVUE` est le numéro indiqué sous **Verification** par `kiros review ID`. La liste complète des commandes est disponible avec `kiros --help`.

## Passer un objectif de la revue à Done

| Quand | Commande | Résultat |
| --- | --- | --- |
| L’agent termine une étape | `kiros done ID ETAPE "preuve"` | Le plan affiche l’étape terminée et sa preuve. D’autres étapes peuvent encore être en cours ou bloquées. |
| Le travail est prêt à être vérifié | `kiros finish ID revue.md` | Kiros vérifie le commit dans une copie propre et affiche le numéro du résultat enregistré. Si les contrôles passent, l’objectif devient `ready`. Un échec le laisse en `needs_attention` et la commande renvoie un code d’erreur. |
| Tu examines une livraison | `kiros review ID` ou `kiros review ID REVUE` | Lis le rapport, les livrables, le commit et les résultats des contrôles. Sans numéro, tu ouvres la dernière revue. |
| Tu acceptes la version examinée | `kiros complete ID REVUE` | L’objectif passe à `done`. Ses notes dans `kiros show ID` indiquent la revue acceptée. Le rapport et le patch restent accessibles. |
| Tu veux demander une modification | `kiros follow-up ID REVUE "Couvrir le cas du fichier vide"` | Une demande sur la dernière revue rouvre l’objectif, y compris après son acceptation. L’agent choisit son mode de travail et la prochaine livraison indique à quelle revue elle répond. |

Pour enregistrer une page HTML autonome avec la revue Markdown, lance `kiros finish ID revue.md --html revue.html`. Si la version consultée contient du HTML, `kiros review ID` indique son chemin. Ouvre ce chemin à l’adresse locale affichée par `kiros web`.

Le panneau de revue affiche le HTML et garde le Markdown accessible. Utilise **Open full page** pour lire la page dans son propre onglet, **Copy link** pour copier l’URL locale ou **Download HTML** pour enregistrer un seul fichier à lire hors ligne. Le lien désigne une version précise et dépend de l’adresse du serveur local. Choisis un port fixe pour réutiliser le lien après un redémarrage du serveur.

**Dans le navigateur**, ouvre l’objectif dans **In review**, lis la dernière revue réussie et choisis **Mark as done** en haut de la fiche. Confirme son numéro. Tu retrouves l’objectif dans **Done** dans la barre latérale. **Request follow-up** se trouve sous la revue enregistrée. [Ouvrir la factory](get-started.md#ouvrir-la-factory)

Si l’acceptation échoue, consulte `kiros show ID` et `kiros review ID`. Si une nouvelle revue a été livrée, lis cette version. Résous les décisions ouvertes et termine les étapes restantes. Si un contrôle a échoué ou que le commit de la copie de travail a changé, corrige le problème et livre une nouvelle revue avec `kiros finish`. Accepter deux fois la même revue conserve une seule note d’acceptation.

## Piloter la file

| Action | Commande |
| --- | --- |
| Créer un objectif et demander ses livrables | `kiros add "Corriger les exports vides" patch report` |
| Voir la progression puis repérer les étapes en cours et bloquées | `kiros list`, puis `kiros show ID` |
| Lancer l’agent principal ou préparer la copie de travail pour ta session | `kiros run ID codex` ou `kiros start ID` |
| Arrêter le travail et garder l’accès à l’objectif et à ses revues | `kiros stop ID` |
| Retirer de Kiros un objectif en file, arrêté ou terminé | `kiros delete ID` |
| Rattacher un terminal Herdr existant à l’objectif | `kiros attach ID NOM herdr TERMINAL` |
| Reprendre le terminal de l’agent principal ou d’un worker rattaché | `kiros open ID` ou `kiros open ID NOM` |
| Consulter les décisions des projets locaux et répondre dans le bon dépôt | `kiros inbox`, puis `kiros -C CHEMIN answer REF "choix" REVISION` |
| Répondre à une décision dans tes propres mots | `kiros answer REF "Utilise JSON pour les nouveaux exports" REVISION --custom` |
| Maintenir le blocage et motiver le refus | `kiros reject REF "Attends la validation du partenaire" REVISION` |
| Préciser la demande d’un objectif | `kiros context ID "Le fichier reçu peut être vide"` (`--notify`, `--priority`, `--key` en option) |
| Exporter le dernier patch vérifié | `kiros patch ID > changement.patch` |
| Publier ou actualiser la PR en brouillon d’une revue vérifiée avec un livrable PR | `kiros publish ID` |

Pour des changements à intégrer au dépôt, l’agent livre par défaut une PR en brouillon après réussite des contrôles. Pour choisir un autre mode, précise-le dans la demande, par exemple « livre seulement un patch ». Un résultat sans patch reste local. L’agent publie via `result.publish`. Pour publier toi-même un livrable PR vérifié, lance `kiros publish ID`. [Choix du titre de PR](api.md)

L’acceptation enregistre ta décision de revue. La publication d’une PR et sa fusion dans Git sont deux actions distinctes. Un résultat accepté satisfait un prérequis de résultat vérifié. Un prérequis d’intégration exige aussi que le commit vérifié figure dans l’historique Git de départ de l’objectif dépendant. [Piloter les objectifs](coordination.md)

### Codex

```sh
kiros codex-model set gpt-6.3-astra
kiros codex-model set gpt-6.2-sol export
kiros codex-model show export
# {"model":"gpt-6.2-sol","source":"objective"}
kiros codex-model reset export
kiros codex-model show
# {"model":"gpt-6.3-astra","source":"user"}
kiros codex-model reset
# {"model":"gpt-6.2-sol","source":"default"}
```

## Orienter les PR selon leur risque

Dans **Settings**, ouvre **Edit pull request risk policy**. Le mode **Observation** consigne la décision de Kiros sans lancer la fusion. **Automatic merge** permet à Kiros de tenter la fusion quand la PR remplit les conditions.

| Action | Commande |
| --- | --- |
| Lire la politique courante | `kiros risk-policy show` |
| Remplacer la politique si elle correspond au fichier précédent | `kiros risk-policy set PREVIOUS.json POLICY.json` |
| Enregistrer la revue HTML et la preuve du périmètre | `kiros finish ID REVIEW.md --html REVIEW.html --merge-proof PROOF.json` |
| Évaluer ou tenter la fusion après la CI | `kiros merge ID PR METHOD` |
| Consulter les tentatives enregistrées | `kiros merge-history ID` |

Pour associer la preuve d’une annulation ou d’une reprise après une fusion automatique, lance `kiros merge-outcome ID ATTEMPT reverted|reworked EVIDENCE`.

Avec `"mergeBelow": 2`, seul le niveau 1 est éligible. Lis le niveau et ses raisons dans `kiros review ID` ou dans la section de vérification de la revue HTML. `PR` est le numéro GitHub et `METHOD` vaut `merge`, `squash` ou `rebase`. Si l’état vaut `blocked` ou `human-review`, la commande signale un échec et affiche le motif en JSON. [API de risque et de fusion](api.md#risque-et-fusion-des-pr)

## Gérer les règles privées

Les règles privées s’appliquent aux prochains objectifs dans ce clone. Tu peux aussi les gérer dans **Settings → Private practices** dans le client web.

Après la mise à jour, redémarre tout processus `kiros serve` ou serveur web de développement qui utilise ce clone. Chaque client qui écrit dans le clone doit utiliser la version mise à jour.

| Action | Commande |
| --- | --- |
| Lister les règles avec leur identifiant et leur révision | `kiros private-practice list` |
| Ajouter une règle | `kiros private-practice add "Utilise les données de test locales"` |
| Modifier la règle 3 à la révision 1 | `kiros private-practice update 3 1 "Recrée les données de test locales"` |
| Supprimer la règle 3 à la révision 2 | `kiros private-practice delete 3 2` |

Ces commandes renvoient du JSON. Utilise l’identifiant et la révision de la liste actuelle ou de la dernière modification réussie. Si une modification ou une suppression échoue parce que la révision a changé, relis la règle dans la liste avant de réessayer.

## Piloter depuis le terminal

Chaque commande ci-dessous appelle la même méthode que `kiros api`. La [référence API](api.md) détaille les paramètres, et le client web utilise le sous-ensemble qui y est décrit.

| Tâche | Commande | Méthode API |
| --- | --- | --- |
| Publier un playbook et ses étapes depuis un JSON | `kiros plan ID plan.json` | `objective.plan` |
| Démarrer une étape, puis enregistrer sa preuve | `kiros step ID ETAPE`, `kiros done ID ETAPE "preuve"` | `step.start`, `step.done` |
| Demander une décision humaine | `kiros ask ID catégorie priorité "question" "preuve" --option A --key CLE` | `decision.ask` |
| Remplacer les prérequis avant l’admission | `kiros depend ID --after AUTRE` | `objective.dependencies` |
| Retrouver une cause déjà signalée | `kiros friction --causes` | `improvement.causes` |
| Noter un retour ou une difficulté | `kiros note ID "texte" --kind friction`, puis `kiros friction` | `objective.note`, `improvement.list` |
| Proposer une pratique | `kiros propose ID "pratique" --key CLE` | `improvement.propose` |
| Retirer le lien d’un worker | `kiros detach ID NOM` | `worker.detach` |
| Créer un objectif avec un ID ou une source choisis | `kiros add "demande" report --id exports --source AUTRE` | `objective.add` |

## Lancer et mettre à jour le client

| Commande | Effet |
| --- | --- |
| `kiros web` | Sert la factory du projet à l’adresse locale indiquée dans le terminal. Garde ce terminal ouvert pendant l’utilisation. |
| `kiros web --port 8080` | Utilise le port local choisi. Si tu omets le port ou indiques 0, Kiros choisit un port disponible. |
| `kiros update` ou `kiros upgrade` | Met à jour la CLI installée, son client web et les skills depuis la branche officielle main. |
| `kiros update --auto` / `kiros update --no-auto` | Active ou désactive les vérifications automatiques du serveur web (environ toutes les cinq minutes) et de la CLI (quotidiennes). Elles sont désactivées par défaut. |
| `kiros api` / `kiros serve` | Lit une requête JSON sur l’entrée standard ou expose l’API du projet sur un socket Unix local pour un autre client. |

Lance la mise à jour depuis l’installation qui sert le client web. Après une mise à jour réussie, le serveur termine les requêtes en cours puis sert la nouvelle version à la même adresse. Un onglet ouvert conserve le brouillon en cours et recharge l’interface après fermeture du formulaire. Si le serveur utilisait une version antérieure à la mise à jour à chaud, relance `kiros web` une fois après la mise à niveau. Pour une copie de développement, mets les sources à jour avec Git puis relance ta version. [Référence API](api.md) · [Construire un client](build.md)

## Piloter les demandes et les revues

Lance `kiros workflow` pour lister les méthodes d’orchestration. Indique la méthode et éventuellement un fichier contenant ses paramètres JSON. Utilise `-` pour lire l’entrée standard. Consulte les [paramètres de l’API](api.md#orchestration) et le [guide d’orchestration](orchestration.md).

```sh
kiros workflow request.list
echo '{"id":"inbox"}' | kiros workflow initiative.get -
kiros initiative-wait inbox 12
```

La dernière commande attend les événements du chantier existant inbox après le curseur 12. Reprends au numéro du dernier événement traité.
