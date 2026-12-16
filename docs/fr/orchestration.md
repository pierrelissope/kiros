# De la demande à la livraison

Ce guide décrit le tri des demandes, la coordination de plusieurs objectifs et la vérification du résultat sur la branche cible. Les schémas précisent qui intervient et dans quelles conditions. Pour retrouver les commandes et les boutons de la version actuelle, va à [Utiliser ce parcours](#utiliser-ce-parcours).

## 1. Qualifier la demande avant de coder

Vérifie si le problème existe et relève les preuves manquantes avant de lancer le travail.

[Triage et choix du playbook](routing.md)

## 2. Choisir la bonne taille de travail

Choisis des étapes pour un résultat unique ou une initiative pour plusieurs livraisons.

[Objectifs, workers et étapes](objectives.md)

### Exemple de feature à plusieurs étapes

[Routing et Poteto Mode](workflows.md)

## 3. Coordonner les objectifs

Laisse avancer les objectifs indépendants pendant que les autres attendent leurs preuves.

[Coordinateur et exécution parallèle](coordinator.md)

### Quand plusieurs conditions doivent être réunies

[Dépendances et décisions](dependencies.md)

## 4. Déterminer la revue nécessaire

Choisis les critères de review et les verdicts bloquants.

[Reviews indépendantes et arbitrage](reviews.md)

## 5. Corriger, arbitrer et versionner

Rattache chaque retour à la version relue. Revérifie les corrections.

[Artefacts de review et follow-ups](artifacts.md)

### Lire et répondre à son rythme

[Artefacts de review et follow-ups](artifacts.md)

## 6. Maîtriser la charge et apprendre

Vérifie les places disponibles et signale les problèmes récurrents.

[Frictions et propositions d’amélioration](improvement.md)

## 7. Prouver la livraison globale

Lance le scénario approuvé sur le commit intégré de la branche cible.

[QA finale sur la branche cible](qa.md)

## Utiliser ce parcours

Mets à jour la CLI Kiros utilisée par Herdr avant d’activer les nouveaux rôles. Servir Web depuis un checkout ne met pas à jour la commande des terminaux existants. La CLI doit résoudre `kiros playbook kiros-triage`, `kiros-coordinator` et `kiros-review` depuis la même version que Web.

### Envoyer une demande

[Triage et choix du playbook](routing.md)

### Approuver le plan et lancer les agents

[Initiatives et révisions du plan](initiatives.md)

### Relire et demander des changements

[Artefacts de review et follow-ups](artifacts.md)

### Vérifier la branche cible

[QA finale sur la branche cible](qa.md)

### Joindre des fichiers privés

[Joindre des fichiers privés](attachments.md)
