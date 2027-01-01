# Démarrer

Installe Kiros une fois sur macOS ou Linux. Configure ensuite chaque projet dans son propre dépôt Git. Il faut au moins un commit.

## Installer Kiros

### Avec Bun

```sh title="Terminal"
bun add --global github:pierrelissope/kiros
kiros install-skills
kiros --version
```

Si le terminal ne trouve pas `kiros`, ajoute le dossier indiqué par `bun pm bin -g` au PATH.

### Avec le binaire autonome

Utilise Bun ou Node.js avec npm et npx. Lance ces commandes en dehors de ton projet. Le script compile Kiros dans `~/.local/bin` et installe aussi les skills.

```sh
git clone https://github.com/pierrelissope/kiros.git
(cd kiros && ./install.sh)
export PATH="$HOME/.local/bin:$PATH"
kiros --version
```

Pour garder ce chemin dans les prochains terminaux, ajoute la ligne `export` à la configuration de ton shell.

### Consulter les playbooks

Lance `kiros playbook` pour voir les méthodes de travail disponibles. Pour lire le guide de développement d’une fonctionnalité, ouvre le fichier indiqué par `kiros playbook feature`.

### Choisir comment lancer les agents

Les deux installations enregistrent les skills pour Codex et Claude Code. Vérifie que `kiros skill kiros` affiche un chemin, puis ouvre une nouvelle session dans **ton projet**.

- **Avec un agent déjà ouvert**, tu peux configurer le projet, préparer un objectif et lire les revues sans Herdr.
- **Pour lancer le tri et les agents depuis Kiros**, installe [Herdr Core](https://herdr.dev/core/). Vérifie `hc --version` dans le terminal qui lancera Kiros et connecte-toi au CLI de l’agent choisi.

> **Accès des agents.** Kiros lance les agents responsables sans confirmation des commandes. Codex fonctionne aussi sans sandbox. Un worktree sépare les modifications Git. Pour limiter l’accès à la machine, utilise un environnement isolé.

## Configurer ton projet

Dans la session de ton agent, saisis la demande correspondante.

- Dans Claude Code, saisis `/kiros Configure Kiros pour ce projet.`
- Dans Codex, saisis `$kiros Configure Kiros pour ce projet.`

L’agent vérifie l’installation et lit les scripts, la CI, les règles de contribution et la mémoire Kiros du projet. Il propose les checks et les pratiques, te demande de trancher les choix encore ouverts et te montre ce qu’il compte enregistrer. Choisis **Git** pour partager `.kiros/` avec l’équipe ou **Local** pour le garder dans ce clone. Relis la proposition avant d’autoriser les modifications et les essais.

L’agent lance les checks approuvés qui ciblent un environnement local connu, dans un worktree vierge. Son bilan distingue ce qu’il a vérifié, déduit, laissé de côté ou trouvé bloqué. Il peut aussi te proposer des améliorations à choisir.

Pour revoir la configuration, relance la même demande. L’agent repart de tes réglages et de ta mémoire et te montre les différences avant de les appliquer.

### Configurer à la main

Avec `kiros setup`, choisis le stockage, puis garde, remplace ou efface les commandes de vérification. Pour les remplacer, saisis `replace`, puis une commande par ligne dans l’ordre d’exécution. Termine par une ligne vide. Inclus l’installation des dépendances si nécessaire. Relis les consignes et les décisions que l’agent peut prendre seul avant de confirmer.

Kiros enregistre les réglages dans `.kiros/factory.json` et crée `.kiros/README.md` si nécessaire. Tu peux y ajouter des liens vers tes guides. Les options `--local` et `--versioned` appliquent directement le mode de stockage sans ouvrir le questionnaire.

- **Git** est le mode par défaut des nouveaux projets. Committe `.kiros/` pour partager les règles et les guides.
- **Local** garde le dossier dans ce clone. Passe par `kiros setup --local` pour l’ignorer dans Git et en copier le contenu dans les prochains worktrees Kiros.

Si Git suit déjà `.kiros/`, `git rm -r --cached -- .kiros` retire le dossier de l’index et garde les fichiers sur disque. Committe la suppression avant de passer en mode local. Les anciennes versions restent dans l’historique. Pour repartager le dossier, lance `kiros setup --versioned`, puis vérifie ce que tu ajoutes au commit. [Mémoire du projet et pratiques privées](how-it-works.md)

## Ouvrir la factory

Lance `kiros web` et ouvre l’adresse locale affichée. Laisse le terminal ouvert pendant que tu utilises le client. Avec `kiros web --port 8080`, tu peux garder la même adresse dans tes favoris. Ctrl+C arrête le serveur web. Le projet garde ses objectifs et ses revues.

### Envoyer une demande

Dans **Objectives**, choisis **New objective** ou appuie sur `n`. Décris le résultat attendu. Ajoute une capture avec **Attach files** ou colle-la avec Ctrl+V ou Cmd+V.

- **Avec Herdr**, vérifie **Advanced options → Triage runtime**. Codex est présélectionné. Si tu utilises Claude Code, sélectionne **Claude**. Décoche **Start work automatically after triage** pour décider quand démarrer le travail. **Create objective** lance le tri dans les deux cas.
- **Sans Herdr**, choisis **Advanced options → Direct objective → Add to queue**. [Prépare ensuite le travail avec ton agent](#obtenir-un-premier-resultat).

Dans **Objectives**, déplie la ligne de ta demande pour voir les sous-objectifs et leurs dépendances. Ouvre le parent pour approuver le plan. **Needs you** regroupe les décisions et les vérifications en échec. **Waiting** indique ce qui bloque le travail.

### Lire les décisions et les revues

L’**Inbox** rassemble décisions, propositions de pratique et notifications. Choisis une option ou écris ta réponse pour résoudre une décision. **Add context**, dans l’objectif, ajoute une précision sans résoudre la question. **Ask Question** ouvre une conversation privée avec l’agent et peut reprendre jusqu’à cinq échanges récents. [Répondre depuis l’Inbox](coordination.md#decider-dans-linbox)

Dans une revue, tu peux lire le HTML ou le Markdown, examiner les résultats des checks et télécharger le patch. **Open full page** ouvre le HTML dans un onglet. **Download HTML** enregistre une copie lisible hors ligne. Sur la dernière revue éligible, **Mark as done** enregistre ton accord. La publication et la fusion de la PR se gèrent à part.

### Retrouver ou arrêter un objectif

**⌘K** sur macOS ou **Ctrl+K** ouvre la recherche. **?** affiche les raccourcis. Sur un objectif, ouvre **Worker sessions** pour retrouver les sessions déclarées et les terminaux Herdr. Fermer la vue du terminal laisse l’agent tourner. Ouvre **Workspace tools**, puis **Settings**, pour gérer les **Private practices** ou activer un son pour les nouvelles demandes de décision.

Ouvre **Objective actions** pour arrêter ou supprimer un objectif. **Stop objective** arrête le travail de l’agent et garde l’objectif consultable. Cet arrêt est définitif. **Delete objective** retire l’objectif et ses revues de Kiros. Les deux actions conservent le worktree Git.

## Obtenir un premier résultat

Dans **New objective**, saisis cette demande.

> Trouve comment ce projet lance ses tests. Livre un rapport avec la commande et le fichier qui la définit.

Choisis **Advanced options → Direct objective → Add to queue**. Puis choisis comment démarrer.

- **Avec Herdr**, ouvre l’objectif et clique sur **Launch agent**.
- **Sans Herdr**, lance `kiros list` dans un autre terminal du projet. Remplace `ID` par l’identifiant affiché et lance `kiros start ID`. Cette commande prépare le dossier de travail. Dans ton agent, demande « Utilise le skill Kiros pour reprendre l’objectif ID dans le dossier indiqué et enregistrer le rapport. » [Exemple en terminal sans agent](examples.md#produire-un-rapport-en-terminal)

Dans **Objectives → In review**, ouvre le rapport et vérifie la commande proposée. S’il manque un prérequis, [demande une correction](artifacts.md) sur cette version. **Mark as done** valide le résultat.

## Vérifier la fusion automatique

Ouvre **Workspace tools → Settings → Edit merge rules**. Par défaut, chaque PR exige une revue humaine. Choisis **New tests and exact renames** en mode **Observation** pour essayer les règles sans fusionner. [Configurer la fusion automatique](merge.md)

## Mettre Kiros à jour

`kiros update` ou `kiros upgrade` installe le dernier build officiel de `main`, avec le client web et les skills correspondants. Si le serveur web lancé gère la mise à jour à chaud, son adresse reste la même. Un terminal connecté ou une fenêtre ouverte peut retarder le rechargement du navigateur.

Les vérifications automatiques sont désactivées au départ. Active-les avec `kiros update --auto` ou coupe-les avec `kiros update --no-auto`. Le serveur web installé vérifie environ toutes les cinq minutes. Sans serveur actif, l’usage de la CLI déclenche au plus une vérification par jour.

Si ta version ne connaît pas `update`, relance l’installation d’origine. Pour un binaire autonome, lance `git pull --ff-only && ./install.sh` sur `main` dans ton clone de Kiros.

## Résoudre les problèmes au démarrage

| Symptôme | À vérifier |
| --- | --- |
| Le terminal ne trouve pas Kiros | Vérifie que le PATH contient le dossier de `bun pm bin -g` ou `~/.local/bin`. Lance `kiros --version` depuis le terminal qui démarrera Web ou Herdr. |
| L’agent ne propose pas le skill Kiros | Lance `kiros install-skills`, puis ouvre une nouvelle session. Vérifie la présence de `~/.claude/skills/kiros/SKILL.md` pour Claude Code ou de `~/.agents/skills/kiros/SKILL.md` pour Codex. |
| Le sandbox bloque `project.inspect` | Autorise Kiros à initialiser ses métadonnées dans le répertoire commun de Git depuis la demande de permission de l’agent, si elle est disponible. Sans cet accès, la configuration s’arrête à l’exploration. |
| L’objectif reste en file | Lis les prérequis avec `kiros show ID`. Vérifie Herdr et la connexion de l’agent choisi. Utilise `kiros start ID` si tu veux seulement préparer le worktree. |
| Un check passe chez toi mais échoue à la livraison | Ouvre la sortie du check dans la revue. Ajoute le setup nécessaire dans une copie propre, puis relance la vérification du commit. |
| L’état d’une PR semble périmé | Vérifie la version de revue ouverte et l’accès du serveur web à ton profil `gh` authentifié. |
