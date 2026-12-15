# Piloter un objectif

> Corrige l’export vide et ouvre une PR avec un artifact de revue.

Écris cette demande telle quelle. L’agent utilise `poteto-mode` pour choisir le playbook et enregistre son nom. Si le skill est indisponible ou si tu imposes un autre parcours, l’agent en indique la raison dans les notes de l’objectif. Un passage de relais reprend le playbook enregistré. Une enquête peut donner lieu à un rapport. Les changements à intégrer au dépôt sont livrés par PR, sauf si tu choisis un autre mode de livraison.

## Lancer et reprendre

`kiros add "…"` met la demande en file et affiche son ID. Si tu pilotes depuis un terminal, remplace `ID` par cet identifiant.

```sh
kiros run ID claude
kiros open ID
kiros context ID "Le format CSV sert aussi aux intégrations partenaires."
kiros handoff ID codex "Le cas vide est reproduit. Le test rouge est dans export.test.ts."
```

Le lancement nécessite Herdr Core (`hc`) et la CLI du runtime choisi, déjà connectée. Kiros ouvre une session principale dans le worktree de l’objectif. La relancer retrouve le terminal vivant. Le propriétaire décide quand déléguer. Il peut lier plusieurs workers avec `kiros attach ID NOM herdr TERMINAL` ou `kiros attach ID NOM web URL`. `kiros open ID NOM` y donne accès.

Lors d’un `run` ou d’un `handoff`, Kiros lance Codex avec `--no-daemon --yolo` ou Claude Code avec `--dangerously-skip-permissions`. Ces modes désactivent les confirmations de commandes du runtime. Codex désactive aussi son sandbox. Le worktree isole les changements Git ; utilise un environnement isolé pour limiter les accès de l’agent.

L’agent peut enregistrer son plan directement. Pour une action qui attend encore ton autorisation, il doit appeler `decision.ask` avant d’agir. Cette demande apparaît dans `kiros inbox`. Une invite native (par exemple une connexion au runtime) reste dans le terminal. Les sessions déjà ouvertes gardent leur mode de lancement.

Fais le passage de relais depuis un terminal distinct, après avoir arrêté les écritures des sous-agents et enregistré ce qu’il faut reprendre. Kiros termine l’ancienne session principale et lance la suivante dans le même worktree. Les fichiers, le contexte ajouté, la synthèse de reprise et les décisions sont disponibles. L’historique de chat reste dans son runtime. Pour utiliser un agent déjà ouvert, `kiros start ID` prépare uniquement le checkout.

## Lire le plan d’un coup d’œil

Pendant le cadrage, `kiros show ID` affiche `framing` et le playbook dès que l’agent l’a choisi. L’agent publie un titre court avec les premières étapes. La file affiche ce titre avec la progression. Ouvre l’objectif pour retrouver la demande complète. Pour un backend de back-office, tu pourrais voir ceci pendant l’exécution.

```text
Playbook: feature · 1/4 steps
  [done] contrat · Définir les routes · Schéma relu
  [blocked] routes · Implémenter les routes · decision …
  [running] types · Générer les types du client
  [blocked] tests · Tester les permissions · needs routes · decision …
```

Ici, la question sur les rôles bloque `routes` et, par dépendance, `tests`. Le worker qui génère les types peut continuer. Une réponse dans l’inbox lève le blocage correspondant. Les tests peuvent commencer une fois les routes terminées. `kiros list` affiche le compteur pour chaque objectif. `kiros wait ID routes` permet à une session en cours d’attendre cette étape précise.

L’agent peut préciser le plan au fil de ses découvertes. Les étapes terminées conservent leur preuve et restent consultables après un passage de relais.

## Attendre juste ce qu’il faut

| Cet objectif a besoin… | À ajouter à `kiros add "…"` |
| --- | --- |
| du résultat vérifié d’un autre objectif | `--after ID_PARENT` |
| de l’acceptation de la revue | `--done ID_PARENT` |
| de la fusion sur GitHub de la PR de la dernière revue | `--merged ID_PARENT` |
| de son commit vérifié dans l’historique de départ | `--integrated ID_PARENT` |
| d’un fait précis, par exemple un contrat validé | `--signal ID_PARENT contrat` |

Les conditions se cumulent. L’agent ou ton intégration enregistre le fait avec `kiros signal ID_PARENT contrat "Schéma validé par le consommateur"`. Une vérification externe relève de l’émetteur du signal. `kiros wait ID` attend que toutes les conditions soient réunies. Tu peux interrompre cette commande et la relancer. Le démarrage revérifie les conditions et conserve la preuve qui a permis de démarrer. Chaque objectif garde son propre checkout.

## Décider dans l’inbox

`kiros inbox` affiche les éléments en attente dans les dépôts enregistrés de ton compte local, même en dehors d’un dépôt. L’agent consulte d’abord le code et réalise les tests à sa portée. S’il lui manque une décision humaine, il enregistre la question, ses recherches et sa recommandation. Dans une conversation active, il relaie la même référence. Réponds dans le chat via l’agent ou directement avec `kiros -C CHEMIN_DU_DÉPÔT answer RÉF "ta réponse"`. Une réponse valide libère les étapes concernées. Pour refuser et conserver le blocage, utilise `kiros reject RÉF "motif"`. Après un refus ou une expiration, tu peux reconsidérer la question avec `kiros renew RÉF RÉVISION`, puis répondre avec `kiros answer RÉF "choix" NOUVELLE_RÉVISION`. Le contexte et les réponses sont lus aux points de suivi de l’agent.

Si les choix proposés ne conviennent pas, utilise `kiros answer RÉF "Utilise JSON pour les nouveaux exports" --custom`. Kiros conserve tes mots dans la décision. Tu peux relire la réponse avec `kiros show ID`. Si tu veux seulement préciser la demande, utilise `kiros context ID "Les anciens clients lisent le CSV"`. La décision reste dans l’inbox.

Quand tu réponds, Kiros enregistre la décision puis prévient la session Codex ou Claude lancée pour cet objectif. Même après avoir rendu la main, l’agent reçoit un message qui lui demande de relire la décision et de reprendre les étapes autorisées. Un refus maintient le blocage. Une session ouverte manuellement peut attendre avec `kiros wait ID`, puis lire la réponse avec `kiros show ID`.

Dans `.kiros/factory.json`, `"autoDecide": ["format"]` autorise une recommandation de routine dans la catégorie `format`. Une question critique reste ouverte, y compris pour les catégories réservées `authorization`, `destructive` et `security`. Une note remonte par défaut sans bloquer. Le contexte ajouté s’adresse aux workers. Passe `--notify` pour le faire aussi apparaître dans l’inbox.

## Vérifier et améliorer

Pour une feature, le skill `kiros-feature-review` prépare une revue pour quelqu’un qui découvre l’objectif. En deux à trois minutes, on doit pouvoir retrouver le problème, le changement observable, la preuve et la décision à prendre. Un exemple suit une action de bout en bout, de la commande ou du geste jusqu’au résultat visible, puis aux fichiers qui le rendent possible. Pour chaque nouvelle commande, le lecteur retrouve quand la lancer, ce qu’elle change et comment vérifier son effet. La revue situe les fichiers modifiés par rôle, explique les impacts clients et signale les migrations ou communications encore nécessaires. Si le changement traverse plusieurs composants ou modifie ce que deux worktrees partagent, le skill recommande un petit schéma du parcours, accompagné du test qui vérifie ce comportement. Les preuves détaillées, la preview et la PR sont accessibles par liens. Si le runtime le permet, un ChatGPT Site ou un Claude Artifact peut présenter cette même revue.

`kiros finish ID revue.md --as report --check 'bun test export.test.ts'` ajoute un contrôle spécifique aux contrôles obligatoires du projet. Kiros exécute ces commandes dans une copie propre du commit et conserve leurs sorties. L’agent décrit séparément ses essais manuels, leurs résultats, leurs preuves et les cas encore incertains. Lis l’artifact avec `kiros review ID`. Un objectif peut demander plusieurs livrables. Répète `--as` pour préciser les types ou joins du Markdown avec `--report FICHIER` et `--artifact FICHIER`.

L’agent appelle `result.publish` après une revue dont les contrôles ont réussi, avec un livrable PR et un patch non vide. Il te donne ensuite le lien de la PR en brouillon. Pour publier toi-même un livrable PR vérifié, utilise `kiros publish ID`.

Une proposition de pratique arrive dans l’inbox avec `kiros propose ID "Vérifier le CSV vide"`. La réponse `private` l’applique aux prochains objectifs dans ce clone. `project` modifie le fichier de pratiques dans le checkout principal. En mode Git, committe la modification pour la partager. En mode local, le prochain objectif reçoit le fichier mis à jour à son démarrage. `decline` clôt la proposition. SQLite conserve localement les décisions et l’exécution dans le dossier Git commun aux worktrees. [Référence API](api.md)

Retrouve les propositions issues de blocages récurrents et leurs taux avant et après correction avec `kiros improvements`. [Exemple de fixture manquante](examples.md)

## Demander une suite

Depuis le dépôt, envoie `kiros follow-up ID NUMÉRO "Montre-moi que B fonctionne après la suppression de A"`. Prends le numéro de la revue sauvegardée dans `kiros review ID`. Kiros conserve la remarque, la revue et le checkout. Pour chaque nouvelle suite, Kiros invoque `$poteto-mode` dans Codex ou `/poteto-mode` dans Claude Code, avec la remarque, la référence de la revue et le nom du playbook précédent. Le routeur peut sélectionner à nouveau le même playbook. L’objectif reste en phase `routing` jusqu’à ce que le worker enregistre le playbook choisi pour cette revue avec `objective.plan`. Si le skill est indisponible, la suite reste en attente.

Une répétition de la même demande pour cette revue réutilise l’envoi. En cas de statut `pending`, réessaie après avoir rétabli le runtime. En cas de statut `unconfirmed`, inspecte le terminal avant de reprendre par un handoff. La nouvelle livraison indique le numéro de la revue à laquelle elle répond. Utilise `kiros review ID NUMÉRO` pour relire la version précédente.
