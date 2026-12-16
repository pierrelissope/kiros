---
title: Découvrir Kiros
---

# Tes agents, *tes règles.* { #documentation-de-kiros }

Lancer huit agents en parallèle, c’est facile. Leur faire livrer du code comme tu le ferais, ça demande du boulot.

Avec Kiros, Claude Code et Codex suivent les mêmes pratiques. Tu retrouves au même endroit les worktrees Git, les décisions et les résultats vérifiés. Tu vois ce qui peut avancer et ce qui attend ton feu vert. [Comment fonctionne Kiros](how-it-works.md)

## Exemple d’objectif

Tu demandes à Kiros de corriger un export CSV qui plante quand la liste est vide. Voilà comment se déroule l’objectif `csv-export`.

1. Suivre le playbook pour reproduire le plantage avec une liste vide.
2. Corriger l’export et ajouter un test de régression dans le worktree de l’objectif.
3. Lancer les checks du projet sur le commit.
4. Relire les preuves et la PR en brouillon.

## Travailler avec Kiros { #travailler-avec-kiros }

### Partager les mêmes pratiques

Range les consignes du dépôt, les commandes de test et les guides de démarrage au même endroit. Claude et Codex peuvent suivre les mêmes playbooks. Le routeur adapte [Pstack](https://github.com/cursor/plugins/tree/398a4386fc824cb5e5aa538b156fccc93c73857a/pstack) au boulot à faire, qu’il s’agisse de reproduire un bug ou de préparer plusieurs livraisons. [Choisir un workflow](playbooks.md)

### Coordonner le travail en parallèle

Chaque objectif a son agent responsable et son worktree. Indique les décisions, résultats vérifiés ou PR fusionnées dont il dépend. Pendant que tu valides le contrat d’API, la migration peut avancer et le client attend. [Définir les dépendances](coordination.md#attendre-juste-ce-quil-faut)

### Relire avec les preuves sous les yeux

Kiros exécute tes checks dans un checkout neuf du commit livré. Tu peux examiner le patch, la sortie des tests et les captures ensemble. Définis quand une revue indépendante est requise, puis décide quand accepter le résultat et publier ou fusionner la PR selon les règles du projet. [Définir les étapes de revue](orchestration.md#4-determiner-la-revue-necessaire)

### Éviter de régler deux fois le même problème

Si deux objectifs rencontrent le même souci de setup avec le même playbook, Kiros peut proposer une pratique. Les objectifs suivants récupèrent la règle si tu l’adoptes. [Voir comment évoluent les pratiques](examples.md#ameliorer-un-playbook)

## Que sait l’agent qui prend la suite ? { #practice-title }

Claude Code passe dix minutes à trouver comment charger les données de test pour un export CSV. Une semaine plus tard, Codex bloque au même endroit sur un export PDF. Les deux agents signalent le même souci de setup avec le playbook `bug-fix`.

Kiros te propose une seule règle dans l’Inbox. « Lance `bun run seed:exports` avant de tester les exports dans ce projet. »

| Ton choix | Ce qui se passe sur l’objectif suivant, un export Excel |
| --- | --- |
| Adopter en privé | Le nouvel agent a la commande de setup dans ses consignes dès le départ. Les objectifs en cours gardent leurs consignes initiales. |
| Refuser | Les consignes restent les mêmes. Le nouvel agent doit encore retrouver la commande de setup. |

Après adoption, `kiros improvements` te montre à quelle fréquence le problème revient sur des objectifs comparables.

## Démarrer dans un projet { #demarrer-dans-un-projet }

Utilise la CLI, le navigateur ou l’API locale dans ton dépôt Git. Le [guide de démarrage](get-started.md) t’accompagne de l’installation jusqu’à ton premier rapport en lecture seule.
