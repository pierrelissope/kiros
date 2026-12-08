# Démarrer

Pars d’une question sur ton projet et retrouve le rapport dans ton terminal. Ce guide couvre la v3 en alpha. Il te faut macOS ou Linux, Git, Bun et un dépôt Git avec au moins un commit.

## Installer Kiros

La première commande installe la CLI depuis GitHub. La seconde installe les skills qui permettent à Codex et Claude Code de piloter Kiros et de préparer la revue d’une feature.

```sh title="Terminal"
bun add --global github:pierrelissope/kiros
kiros install-skills
```

Vérifie avec `kiros --version`. Si le terminal ne trouve pas la commande, ajoute à ton PATH le dossier indiqué par `bun pm bin -g`. Si tu utilises npm et préfères un exécutable autonome, clone le dépôt Kiros et lance `./install.sh` dans cette copie.

L’installation enregistre `poteto-mode` comme skill natif dans Codex et Claude Code. Au démarrage d’un nouvel objectif, Kiros commence son message par `$poteto-mode` ou `/poteto-mode` selon le runtime. Les deux entrées pointent vers le routeur livré avec Kiros.

Kiros inclut les skills et playbooks pstack. Lance `kiros skill` ou `kiros playbook` pour voir les noms disponibles. Une commande comme `kiros playbook feature` affiche le chemin absolu du fichier Markdown, même hors du dépôt. Dans un autre runtime capable de lire un fichier, demande à l’agent de lire le fichier indiqué par `kiros skill kiros`, puis celui de `kiros skill poteto-mode`. Le routeur inclut des adaptateurs Codex, Claude Code et un guide portable. Une mise à jour de Kiros fournit la version correspondante du catalogue.

**Si tu veux que Kiros lance l’agent**, installe Herdr Core et vérifie que `hc --version` fonctionne. `kiros run`, la connexion à ce terminal avec `kiros open` et le passage de relais avec `kiros handoff` utilisent `hc`. Il te faut aussi la CLI Claude Code ou Codex de ton choix, déjà connectée. Si ton agent est déjà ouvert, `kiros start ID` prépare sa copie de travail. La file, les plans, l’inbox et la revue fonctionnent sans Herdr Core. [Installer Herdr Core](https://herdr.dev/core/)

## Mettre Kiros à jour

Lance `kiros update` (ou `kiros upgrade`) depuis n’importe quel dossier. La CLI récupère le dernier commit de la branche `main` officielle et met à jour les skills Kiros et de revue de feature pour Claude Code et Codex.

Avec `kiros update --auto`, l’utilisation de la CLI déclenche une vérification en arrière-plan au plus une fois par 24 heures. La nouvelle version sert aux prochaines commandes. Cette option est désactivée par défaut. Utilise `kiros update --no-auto` pour la désactiver.

Si ta version ne connaît pas encore `update`, refais une fois l’installation ci-dessus. Pour le binaire autonome, lance `git pull --ff-only && ./install.sh` dans le clone de Kiros sur `main`.

## Configurer ton projet

Ouvre ton agent dans **le dépôt du projet sur lequel tu veux travailler**.

> Configure Kiros ici et guide-moi dans les choix.

Choisis les vérifications habituelles et les décisions de routine à déléguer. Le setup crée aussi `.kiros/README.md`. Demande à l’agent « Depuis une copie neuve, comment est-ce que je teste une feature ici ? Essaie le parcours local et ajoute les liens utiles à l’index. » Tu peux aussi configurer le projet dans le terminal avec `kiros setup`.

Choisis où conserver `.kiros/`.

- **Dans Git (par défaut).** Committe le dossier pour partager les pratiques et les guides avec toute personne qui clone le dépôt.
- **En local.** Lance `kiros setup --local` dans le projet. Git ignore le dossier. Chaque nouvel objectif Kiros en reçoit une copie à son démarrage, y compris les guides jamais committés.

Si Git suit déjà le dossier, lance `git rm -r --cached -- .kiros` et committe le retrait avant d’activer le mode local. Les fichiers restent sur disque. Leurs anciennes versions restent dans l’historique Git. Pour partager à nouveau le dossier, lance `kiros setup --versioned`, relis les fichiers et committe ceux que tu souhaites partager.

La commande `kiros --help` liste les commandes disponibles.

## Obtenir un premier résultat

> Utilise Kiros pour trouver comment ce projet lance ses tests. Fais-moi un rapport avec la commande et le fichier où elle est définie.

L’agent enquête dans une copie de travail et enregistre son rapport. Lance `kiros list` à la racine du projet. Copie l’identifiant de la première colonne, puis lance `kiros review ID` en remplaçant `ID` par cet identifiant. Tu retrouves le rapport, le commit concerné et les vérifications effectuées.

[Essayer un exemple en terminal](examples.md) · [Comprendre le fonctionnement](how-it-works.md)

[Lancer Claude ou Codex, suivre les workers et répondre dans l’inbox](coordination.md).
