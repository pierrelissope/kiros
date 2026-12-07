# Kiros

**La brique de base pour construire ta software factory.**

Kiros est un cœur open source pour les équipes qui développent avec des agents. Donne un objectif à ton agent. Kiros le met en file, prépare une copie de travail Git et conserve un résultat que tu peux relire. Tu choisis l’agent, les playbooks et ce qu’il faut vérifier avant la livraison.

[Démarrer](fr/demarrer.md) · [Comment ça marche](fr/fonctionnement.md)

## De la demande à la revue

> Corrige l’export qui plante sur une liste vide et ouvre une draft PR.

Ton agent travaille selon les pratiques du projet. Kiros exécute les vérifications sur le commit livré. Dans la description de la PR, tu retrouves la cause, le changement et les contrôles effectués. Tu peux aussi demander un patch à appliquer toi-même ou un rapport d’enquête.

## Construis ta propre factory

- **Les pratiques vivent dans Git.** Ton équipe partage ses commandes de test et ses playbooks. L’agent peut déléguer des étapes.
- **L’interface t’appartient.** La CLI, le skill et tes propres outils utilisent la même API locale. [Construire un tableau des objectifs](fr/construire.md)
- **La factory peut s’améliorer.** Relie une difficulté aux objectifs concernés, essaie une nouvelle pratique et compare les résultats. [Exemples](fr/exemples.md)

[Contribuer](fr/contribuer.md) · [Référence API](fr/api.md) · [Licence MIT](../LICENSE)
