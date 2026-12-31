# Démarrer

Installe Kiros, configure ton projet avec un agent et enregistre ton premier rapport. Il te faut Git, Bun et un dépôt avec au moins un commit, sur macOS ou Linux.

## Installer Kiros

```sh title="Terminal"
bun add --global github:pierrelissope/kiros
kiros install-skills
kiros --version
```

Si le terminal ne trouve pas `kiros`, ajoute au PATH le dossier indiqué par `bun pm bin -g`. Pour compiler un binaire autonome, clone Kiros et lance `./install.sh` dans ce clone.

`kiros install-skills` enregistre Kiros, le skill de revue et le routeur Pstack pour Claude Code et Codex. Ouvre une nouvelle session d’agent après l’installation pour qu’il charge les skills. `kiros playbook` et `kiros skill` listent le catalogue installé. `kiros playbook feature` affiche le chemin du fichier à lire.

Connecte-toi à Claude Code ou Codex pour configurer ton projet avec l’agent. Si tu veux aussi que Kiros lance des agents, installe [Herdr Core](https://herdr.dev/core/) et vérifie que `hc --version` fonctionne dans le même terminal. La configuration guidée, la file, l’Inbox et les revues fonctionnent sans Herdr.

## Configurer ton projet

Ouvre une session d’agent dans le dépôt à configurer. Saisis la demande qui correspond à ton agent dans cette session.

- Dans Claude Code, saisis `/kiros Configure Kiros pour ce projet.`
- Dans Codex, saisis `$kiros Configure Kiros pour ce projet.`

L’agent vérifie l’installation et lit les scripts, la CI, les règles de contribution et la mémoire Kiros du projet. Il propose les checks et les pratiques, te demande de trancher les choix encore ouverts et te montre ce qu’il compte enregistrer. Choisis **Git** pour partager `.kiros/` avec l’équipe ou **Local** pour le garder dans ce clone. Relis la proposition avant d’autoriser les modifications et les essais.

L’agent lance les checks approuvés qui ciblent un environnement local connu, dans un worktree vierge. Son bilan distingue ce qu’il a vérifié, déduit, laissé de côté ou trouvé bloqué. Il peut aussi te proposer des améliorations à choisir.

Pour revoir la configuration, relance la même demande. L’agent repart de tes réglages et de ta mémoire et te montre les différences avant de les appliquer.

### Configurer à la main

Lance `kiros setup` pour répondre aux questions de la CLI. Renseigne les checks que tu fais avant de fusionner, y compris l’installation des dépendances si le worktree part de zéro. Dans `.kiros/README.md`, mets les liens vers tes guides de tests et de préparation des données.

- **Git** est le mode par défaut des nouveaux projets. Committe `.kiros/` pour partager les règles et les guides.
- **Local** garde le dossier dans ce clone. Passe par `kiros setup --local` pour l’ignorer dans Git et en copier le contenu dans les prochains worktrees Kiros.

Si Git suit déjà `.kiros/`, `git rm -r --cached -- .kiros` retire le dossier de l’index et garde les fichiers sur disque. Committe la suppression avant de passer en mode local. Les anciennes versions restent dans l’historique. Pour repartager le dossier, lance `kiros setup --versioned`, puis vérifie ce que tu ajoutes au commit. [Mémoire du projet et pratiques privées](how-it-works.md)

## Ouvrir la factory

Lance `kiros web` et ouvre l’adresse locale affichée. Laisse le terminal ouvert pendant que tu utilises le client. Avec `kiros web --port 8080`, tu peux garder la même adresse dans tes favoris. Ctrl+C arrête le serveur web. Le projet garde ses objectifs et ses revues.

### Envoyer une demande

Appuie sur `n` ou choisis **New request**. Décris la demande, les critères et les décisions déjà prises. Pour choisir Codex ou Claude pour le tri, ouvre **Advanced options**. Colle une capture avec Ctrl+V ou Cmd+V, ou utilise **Attach files**. [Limites et règles de partage](orchestration.md#joindre-des-fichiers-prives)

Clique sur **Submit request**, pour ouvrir cette demande dans **Requests**. Si elle demande plusieurs objectifs, ouvre **Review plan** depuis la demande ou depuis **Home**. Décoche **Start work automatically after triage** si tu veux lancer toi-même l’agent après le tri. Pour passer directement à la file, ouvre **Advanced options**, choisis **Direct objective**, puis **Add to queue**. Dans l’objectif en file, ouvre **Objective actions** pour ajouter des prérequis. Choisis **Launch agent** quand l’objectif peut démarrer.

### Lire les décisions et les revues

L’**Inbox** rassemble décisions, propositions de pratique et notifications. Choisis une option ou écris ta réponse pour résoudre une décision. **Add context**, dans l’objectif, ajoute une précision sans résoudre la question. **Ask Question** ouvre une conversation privée avec l’agent et peut reprendre jusqu’à cinq échanges récents. [Répondre depuis l’Inbox](coordination.md#decider-dans-linbox)

Dans une revue, tu peux lire le HTML ou le Markdown, examiner les résultats des checks et télécharger le patch. **Open full page** ouvre le HTML dans un onglet. **Download HTML** enregistre une copie lisible hors ligne. Sur la dernière revue éligible, **Mark as done** enregistre ton accord. La publication et la fusion de la PR se gèrent à part.

### Retrouver ou arrêter un objectif

**⌘K** sur macOS ou **Ctrl+K** ouvre la recherche. **?** affiche les raccourcis. Sur un objectif, ouvre **Worker sessions** pour retrouver les sessions déclarées et les terminaux Herdr. Fermer la vue du terminal laisse l’agent tourner. Ouvre **Workspace tools**, puis **Settings**, pour gérer les **Private practices** ou activer un son pour les nouvelles demandes de décision.

Ouvre **Objective actions** pour arrêter ou supprimer un objectif. **Stop objective** arrête le travail de l’agent et garde l’objectif consultable. Cet arrêt est définitif. **Delete objective** retire l’objectif et ses revues de Kiros. Les deux actions conservent le worktree Git.

## Obtenir un premier résultat

Ajoute un objectif direct avec cette demande.

> Trouve comment ce projet lance ses tests. Livre un rapport avec la commande et le fichier qui la définit.

Choisis **Launch agent**, ou lance `kiros start ID` et reprends dans le worktree indiqué avec un agent déjà ouvert. Après livraison, ouvre la revue depuis la file. En terminal, retrouve l’identifiant avec `kiros list`, puis lance `kiros review ID` pour lire le rapport, le commit et les résultats des checks. [Faire le même exercice en terminal](examples.md#produire-un-rapport-en-terminal)

Si un prérequis manque dans le rapport, [demande une correction](artifacts.md) depuis cette version. Compare les deux rapports avant de choisir **Mark as done**.

## Orienter les PR selon leur risque

Dans **Settings**, ouvre **Edit pull request risk policy**. Le mode **Observation** consigne ce que Kiros ferait. **Automatic merge** autorise une tentative si la politique, les vérifications et l’état de la PR le permettent. [Commandes de politique et de fusion](cli.md#orienter-les-pr-selon-leur-risque)

## Mettre Kiros à jour

`kiros update` ou `kiros upgrade` installe le dernier build officiel de `main`, avec le client web et les skills correspondants. Si le serveur web lancé gère la mise à jour à chaud, son adresse reste la même. Un terminal connecté ou une fenêtre ouverte peut retarder le rechargement du navigateur.

Les vérifications automatiques sont désactivées au départ. Active-les avec `kiros update --auto` ou coupe-les avec `kiros update --no-auto`. Le serveur web installé vérifie environ toutes les cinq minutes. Sans serveur actif, l’usage de la CLI déclenche au plus une vérification par jour.

Si ta version ne connaît pas `update`, relance l’installation d’origine. Pour un binaire autonome, lance `git pull --ff-only && ./install.sh` sur `main` dans ton clone de Kiros.

## Résoudre les problèmes au démarrage

| Symptôme | À vérifier |
| --- | --- |
| Le terminal ne trouve pas Kiros | Compare le résultat de `bun pm bin -g` avec le PATH. Lance `kiros --version` depuis le terminal qui démarrera Web ou Herdr. |
| L’agent ne propose pas le skill Kiros | Lance `kiros install-skills`, puis ouvre une nouvelle session. Vérifie la présence de `~/.claude/skills/kiros/SKILL.md` pour Claude Code ou de `~/.agents/skills/kiros/SKILL.md` pour Codex. |
| Le sandbox bloque `project.inspect` | Autorise Kiros à initialiser ses métadonnées dans le répertoire commun de Git depuis la demande de permission de l’agent, si elle est disponible. Sans cet accès, la configuration s’arrête à l’exploration. |
| L’objectif reste en file | Lis les prérequis avec `kiros show ID`. Vérifie Herdr et la connexion de l’agent choisi. Utilise `kiros start ID` si tu veux seulement préparer le worktree. |
| Un check passe chez toi mais échoue à la livraison | Ouvre la sortie du check dans la revue. Ajoute le setup nécessaire dans une copie propre, puis relance la vérification du commit. |
| L’état d’une PR semble périmé | Vérifie la version de revue ouverte et l’accès du serveur web à ton profil `gh` authentifié. |
