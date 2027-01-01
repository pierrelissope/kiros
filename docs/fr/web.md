# Kiros Web

## Ouvrir un projet

1. Lance `kiros web` dans ton dépôt Git. Si tu compiles Kiros, lance `bun run build` dans le dépôt de Kiros, puis remplace `kiros` par le chemin complet de `dist/kiros`.
2. Ouvre le lien affiché dans le terminal. Il se termine par `/p/<id>/` et ouvre l’interface d’origine. Si ton ancien favori pointe vers la racine du serveur, remplace-le par ce lien.
3. Pour utiliser l’espace de travail React, ajoute `react` à la fin du lien pour obtenir `/p/<id>/react`. Les deux interfaces utilisent les mêmes objectifs, décisions et revues en local. Tu n’as aucune donnée à migrer.

Pour revenir à l’interface d’origine, appuie sur **Cmd+K** ou **Ctrl+K** et choisis **Open legacy interface**. Si l’espace de travail ne se charge pas, ouvre directement le lien affiché dans le terminal.

## Ouvrir plusieurs dépôts

Lance `kiros web` dans chaque dépôt. Le premier terminal héberge le serveur. Les suivants affichent le lien du projet puis se ferment. Ouvre `http://kiros.localhost:4242/` pour retrouver les projets. Si ton navigateur ne reconnaît pas ce nom, remplace uniquement `kiros.localhost` par `127.0.0.1` dans le lien.

Dans l’espace de travail React, utilise **Switch project** dans la barre latérale ou appuie sur **Cmd+K** ou **Ctrl+K** et choisis **Switch to** suivi du nom du projet. Seul l’onglet actif change de projet.

Chaque lien contient `/p/<id>/`. Deux dépôts de même nom ont des identifiants distincts. Chaque arbre de travail Git a aussi son propre lien. Les modifications des guides restent dans cet arbre. Les objectifs et les revues restent communs au dépôt. Le serveur conserve les chemins des dépôts sur ta machine. Les objectifs, pièces jointes et revues restent dans chaque dépôt. Si un lien ne fonctionne plus après un déplacement, relance `kiros web` dans le dépôt et utilise le nouveau lien.

Si un autre programme occupe le port, utilise `kiros web --port 8080` dans chaque dépôt. Avec `--port 0`, tu démarres un serveur sur un port libre. Relance le serveur sur le même port pour retrouver tes liens.

## Ajouter Kiros au Dock

1. Lance `kiros web` et garde le premier terminal ouvert. L’application a besoin du serveur local à chaque utilisation.
2. Sous macOS Sonoma 14 ou une version ultérieure, ouvre le lien du projet dans Safari. Choisis **Fichier → Ajouter au Dock**, puis **Ajouter**.
3. Ouvre Kiros depuis le Dock. Si l’application ne connaît encore aucun projet, choisis-en un. Safari et l’application peuvent avoir des espaces de stockage distincts.

Utilise le même hôte et le même port pour tous tes projets. L’application ouvre sa propre fenêtre et mémorise le dernier projet actif et son interface à cette adresse. Si un projet est indisponible, choisis-en un autre ou relance `kiros web` dans le dépôt concerné.

La dernière fenêtre Kiros active affiche sur l’icône le nombre de décisions en attente dans **Inbox**. Quand tu changes de projet, le compteur précédent disparaît. L’affichage dépend du navigateur, du système et des réglages de notification. Si le compteur manque, consulte **Inbox**. Kiros ne peut pas le mettre à jour quand l’application est fermée.

## Retrouver un objectif

**Objectives** s’ouvre au démarrage. Recherche ta demande ou le titre d’un sous-objectif, puis filtre par agent ou par état. **Needs you** réunit les décisions, les plans à approuver et les échecs de vérification. **Waiting** indique les dépendances en attente. Un même objectif peut apparaître dans plusieurs vues si ses sous-objectifs avancent à des rythmes différents. Chaque compteur le compte une seule fois.

## Suivre un objectif

Dans **New objective**, décris le résultat attendu et joins le contexte. **Create objective** ouvre une page qui garde ta demande initiale. Tu y retrouves la réponse, le travail en cours ou le plan proposé. Laisse **Start work automatically after triage** coché pour autoriser le démarrage d’un objectif unique. Dans **Advanced options**, tu peux choisir le runtime de tri ou ajouter un objectif directement à la file.

Dans **Objectives**, chaque demande occupe une ligne. Pour un objectif en plusieurs parties, déplie la flèche à gauche du titre pour voir les sous-objectifs et leurs dépendances. Les touches → et ← ouvrent et replient la ligne sélectionnée. Le filtre retrouve aussi un sous-objectif par son nom. Depuis sa page, le lien en haut ramène à l’objectif parent.

Avant le démarrage, ouvre l’objectif parent pour vérifier les dépendances, les critères et les commandes de test. Chaque révision du plan demande ton accord. **Plan controls** permet de relancer le coordinateur ou de gérer ses autorisations. Une fois les sous-objectifs terminés, Kiros doit encore vérifier le résultat sur la branche cible.

## Décisions et mises à jour

L’**Inbox** compte les décisions bloquantes. Ouvre une décision pour voir quelles étapes elle bloque et y répondre. Ouvre **Updates** pour consulter les notifications et **Practice suggestions** pour examiner les pratiques proposées. Sur un objectif, **Recorded decisions** et **Updates and suggestions** conservent les éléments traités.

## Relire un résultat

Ouvre un résultat depuis **In review** pour lire cette version. Change de version depuis la page de l’objectif ou le lecteur pour retrouver un résultat antérieur. L’adresse conserve la version sélectionnée après un rechargement. Quand la dernière revue a passé les vérifications, utilise **Mark as done** pour terminer l’objectif. Le statut de la pull request s’affiche séparément.

## Quelle action choisir ?

| Besoin | Action | Effet |
| --- | --- | --- |
| Comprendre un choix en attente | **Ask Question** dans l’Inbox ou sur le responsable | Une conversation privée en lecture seule reprend le contexte de son runtime. La décision reste ouverte. |
| Transmettre une info | **Add context** | Ajoute l’information à l’objectif. |
| Trancher | Répondre dans l’**Inbox** | Enregistre ta décision pour le travail concerné. |
| Demander une correction | Envoyer un retour sur la [review](artifacts.md) | Lance un follow-up sur cette version. |

## Terminaux

Sur l’objectif, ouvre **Worker sessions** et choisis **View terminal** sur une session Herdr active. Ce que tu tapes arrive directement dans le terminal du worker. Pour une session terminée, tu retrouves la dernière sortie. Un worker Web lié s’ouvre via **Open session**. Utilise la conversation privée pour poser une question sans écrire dans le terminal actif.

## Settings

Ouvre **Workspace tools**, puis **Settings**. Vérifie séparément la [capacité](coordinator.md), la [review indépendante](reviews.md), les [règles de merge](merge.md) et les [consignes privées](memory.md). Ajouter des places ne donne aucune autorisation de lancement.

[Joindre des fichiers](attachments.md) · [Décisions](decisions.md)
