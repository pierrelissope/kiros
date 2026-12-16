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

Lance `kiros update` (ou `kiros upgrade`) depuis n’importe quel dossier. La CLI récupère le dernier commit de la branche `main` officielle avec le client web et les skills pour Claude Code et Codex. Un serveur web lancé depuis cette installation passe à la nouvelle version à la même adresse locale dès que les requêtes en cours sont terminées. Un onglet ouvert recharge l’interface à la prochaine actualisation, après fermeture du formulaire en cours.

Avec `kiros update --auto`, le serveur web installé vérifie la branche officielle `main` environ toutes les cinq minutes, même sans autre commande. Plusieurs serveurs d’une même installation partagent cette vérification. La mise à jour comprend l’interface, la CLI et les skills. Tant qu’un terminal interactif reste connecté, le serveur continue de répondre avec sa version actuelle. Après déconnexion, l’onglet attend la fermeture des dialogues avant de recharger la page à la même adresse. Il retrouve les filtres, les groupes repliés et la position de défilement. Les agents Herdr continuent de travailler.

Sans serveur web, l’utilisation de la CLI déclenche une vérification au plus une fois par 24 heures. Les mises à jour automatiques sont désactivées par défaut. Utilise `kiros update --no-auto` pour les désactiver.

Si ta version ne connaît pas encore `update`, refais une fois l’installation ci-dessus. Pour le binaire autonome, lance `git pull --ff-only && ./install.sh` dans le clone de Kiros sur `main`.

## Configurer ton projet

Ouvre ton agent dans **le dépôt du projet sur lequel tu veux travailler**.

> Configure Kiros ici et guide-moi dans les choix.

Choisis les vérifications habituelles et les décisions de routine à déléguer. Le setup crée aussi `.kiros/README.md`. Demande à l’agent « Depuis une copie neuve, comment est-ce que je teste une feature ici ? Essaie le parcours local et ajoute les liens utiles à l’index. » Tu peux aussi configurer le projet dans le terminal avec `kiros setup`.

Choisis où conserver `.kiros/`.

- **Dans Git (par défaut).** Committe le dossier pour partager les pratiques et les guides avec toute personne qui clone le dépôt.
- **En local.** Lance `kiros setup --local` dans le projet. Git ignore le dossier. Chaque nouvel objectif Kiros en reçoit une copie à son démarrage, y compris les guides jamais committés.

Si Git suit déjà le dossier, lance `git rm -r --cached -- .kiros` et committe le retrait avant d’activer le mode local. Les fichiers restent sur disque. Leurs anciennes versions restent dans l’historique Git. Pour partager à nouveau le dossier, lance `kiros setup --versioned`, relis les fichiers et committe ceux que tu souhaites partager.

La commande `kiros --help` liste les commandes disponibles. [Commandes de revue, de clôture et de suivi](cli.md)

## Ouvrir la factory

Depuis le dépôt, lance `kiros web` et ouvre l’adresse affichée sur la même machine. Pour conserver un favori, choisis un port avec `kiros web --port 8080`. Garde le terminal ouvert. Ctrl+C arrête le serveur web. Les objectifs et leurs revues restent enregistrés dans le projet.

Choisis **New request** dans la barre latérale, appuie sur `n` ou sélectionne cette action dans la palette de recherche. Décris la demande, choisis Codex ou Claude et sélectionne **Submit and start triage**. Tu peux aussi autoriser un responsable si la demande tient dans un seul objectif. Suis le résultat dans **Initiatives**.

Pour mettre directement un objectif en file, ouvre **Advanced options** dans **New request** et choisis **Direct objective**. L’objectif en file reprend le texte saisi ainsi que les références, exigences et décisions déjà renseignées. Ajoute un prérequis si nécessaire et sélectionne **Add to queue**. Ouvre l’objectif en file et choisis **Launch agent** quand tu veux démarrer le travail via Herdr.

Pour arrêter le travail, ouvre la fiche et choisis **Stop objective**. Confirme pour fermer la session de l’agent principal lancée par Kiros. L’objectif passe dans **Stopped**, où son plan et ses revues restent consultables. L’arrêt est définitif. Pour retirer l’objectif et ses revues de la factory, choisis **Delete objective** et confirme. Tu peux aussi supprimer directement un objectif en file ou terminé. Dans les deux cas, tu conserves la copie de travail Git et les modifications non committées.

L’**Inbox** rassemble les décisions, notifications et propositions de pratique du projet. Pour répondre à une décision, utilise **Choose an option** pour choisir une proposition ou **Write an answer** pour écrire ta propre réponse. **Add context** ajoute une note à l’objectif et laisse la décision ouverte. Kiros enregistre la réponse avec sa révision et affiche le résultat de la transmission à l’agent. La fiche de l’objectif reflète le nouvel état de chaque étape. Une fois le travail livré, ouvre une version de la revue pour lire le résultat, consulter les contrôles, télécharger le patch ou demander une suite. Pour accepter la dernière revue dont les contrôles ont réussi, choisis **Mark as done** en haut de la fiche. Cette acceptation est indépendante de la fusion d’une pull request.

Dans **All objectives**, clique sur le titre d’un groupe pour le replier ou le déplier. Au clavier, place le focus sur le titre et appuie sur Entrée ou Espace. Chaque groupe conserve son état pendant l’actualisation et le filtrage. Après acceptation, **Done** affiche les objectifs sans PR, **Open PRs** les PR ouvertes avec leur motif d’attente connu et **Merged** les fusions confirmées. **PR attention** affiche les PR à publier, fermées sans fusion, ou dont l’état est inconnu ou périmé. Chaque revue affiche son état à côté du lien PR. Lance le serveur avec un profil `gh` authentifié pour actualiser les états GitHub.

Pour entendre une alerte quand un agent demande une décision, ouvre **Settings** et coche **Play a sound for new escalations**. Clique sur **Test sound** pour écouter le son. Garde l’onglet ouvert. Si tu le rouvres, clique une fois dans la page pour autoriser la lecture audio. Ton navigateur garde ce réglage pour la même adresse et le même port.

Dans **Settings → Private practices**, sélectionne **Add private practice** pour écrire une règle qui s’appliquera aux prochains objectifs dans ce clone. Utilise **Edit** ou **Delete** à côté d’une règle existante. Les règles que tu adoptes dans l’**Inbox** avec **Adopt for me in this clone** apparaissent aussi ici. [Gérer les règles privées depuis la CLI](cli.md#gerer-les-regles-privees)

Les objectifs les plus récents apparaissent en premier dans chaque groupe. **Merged** utilise la date de fusion GitHub quand elle est connue. Les autres groupes utilisent l’ordre d’acceptation, de revue ou de création. Le serveur vérifie les PR en arrière-plan avec `gh`.

Avant le lancement, **Add prerequisite** permet de combiner plusieurs conditions. Une revue disponible, une revue acceptée, une PR fusionnée et un commit présent dans l’historique de départ correspondent à quatre conditions distinctes. Quand elles sont toutes remplies, **Launch agent** devient disponible. **Wait for my input** bloque la progression jusqu’à ta réponse. Sur un objectif en cours, l’agent voit ce blocage au prochain contrôle Kiros.

**Ask Question** ouvre une discussion depuis l’objectif ou une décision en attente. Chaque envoi crée une copie temporaire de la session Claude ou Codex de l’agent principal avec les dix derniers messages du chat. La réponse ne tranche aucune décision. Fermer la fenêtre efface la conversation. Les sessions Claude antérieures à cette version n’ont pas d’identifiant enregistré. Codex s’enregistre au premier appel à Kiros depuis son terminal. Dans l’inbox, les notifications ordinaires sont regroupées sous **Notifications** et exclues du compteur.

Dans **Workers**, tu retrouves l’agent principal, les workers rattachés et leurs terminaux enfants actifs dans Herdr. **View terminal** ouvre directement le terminal interactif Herdr. Les sessions terminées affichent leur dernière sortie. Fermer la fenêtre détache le navigateur et laisse le processus actif. **Open in Herdr** ouvre le même terminal pour interagir avec l’agent. Un worker rattaché avec le fournisseur `web` possède un lien **Open session**.

Les icônes de la file et de la fiche utilisent les mêmes repères. L’ambre indique une décision ou un blocage, le bleu une activité en cours, le violet une revue à lire, le vert une étape terminée ou un contrôle réussi et le rouge un échec.

Parcours la file avec `j` et `k`. Appuie sur `gg` pour atteindre le premier objectif ou sur `G` pour atteindre le dernier. Appuie sur Entrée pour ouvrir l’objectif sélectionné. Sur sa fiche, utilise `j` et `k` pour passer d’une commande à l’autre. Appuie sur `g` puis `i` pour ouvrir l’inbox, ou sur `g` puis `q` pour revenir à la file. Appuie sur `Ctrl+H` où que tu sois dans le client pour rejoindre la barre latérale. Si un formulaire est ouvert, il se ferme sans envoyer ton brouillon. Appuie sur `?` pour afficher les raccourcis.

Appuie sur **⌘K** sur macOS ou **Ctrl+K** pour rechercher un objectif. Utilise les flèches et Entrée pour ouvrir un résultat ou choisir une option dans un menu. Dans **Recently opened**, un objectif déjà consulté garde sa place quand tu y retournes. Dans **Current activity**, l’indicateur bleu tourne dès la sélection du playbook et pendant l’exécution de l’objectif. Tu retrouves ce repère sur la fiche. Il respecte le réglage de réduction des animations de ton appareil.

## Obtenir un premier résultat

> Utilise Kiros pour trouver comment ce projet lance ses tests. Fais-moi un rapport avec la commande et le fichier où elle est définie.

L’agent enquête dans une copie de travail et enregistre son rapport. Lance `kiros list` à la racine du projet. Copie l’identifiant de la première colonne, puis lance `kiros review ID` en remplaçant `ID` par cet identifiant. Tu retrouves le rapport, le commit concerné et les vérifications effectuées.

## Orienter les PR selon leur risque

Lis la politique du clone avec `kiros risk-policy show`. Enregistre sa sortie JSON pour fournir l’état précédent à `kiros risk-policy set PREVIOUS.json POLICY.json`. Le seuil `"mergeBelow": 2` rend admissible le niveau 1 seul. Consulte le niveau et les motifs dans `kiros review ID` ou dans la revue Web.

Pour une PR admissible, enregistre la revue HTML et la preuve de périmètre avec `kiros finish ID REVIEW.md --html REVIEW.html --merge-proof PROOF.json`. Une fois la CI suivie, l’agent peut appeler `kiros merge ID PR METHOD` avec le numéro de PR GitHub et la méthode `merge`, `squash` ou `rebase`. En observation, Kiros consigne la décision sans fusionner. La commande sort en échec avec un motif JSON si la fusion est bloquée ou si une revue humaine est requise.

Consulte les tentatives avec `kiros merge-history ID`. Si une fusion automatique est annulée ou reprise, lie la preuve avec `kiros merge-outcome ID ATTEMPT reverted|reworked EVIDENCE`. [Risque et fusion des PR](api.md#risque-et-fusion-des-pr)

[Essayer un exemple en terminal](examples.md) · [Comprendre le fonctionnement](how-it-works.md)

[Lancer Claude ou Codex, suivre les workers et répondre dans l’inbox](coordination.md).
