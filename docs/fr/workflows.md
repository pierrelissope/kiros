# Routing et Poteto Mode

Le triage cadre la demande. Dans chaque objectif, le responsable appelle `poteto-mode` et enregistre son plan. Si le routeur est indisponible ou que tu as imposé une autre méthode, le responsable en note la raison. Utilise `kiros playbook NOM` pour trouver les instructions installées.

| Situation | Parcours et résultat |
| --- | --- |
| Comprendre le comportement | `investigation` produit une réponse étayée. |
| Comparer deux interactions | `prototype` teste une hypothèse avec un essai jetable. |
| Corriger ou construire | `bug-fix` ou `feature` vérifie le changement sur la surface concernée. |
| Préparer plusieurs livraisons | `multi-phase-plan` s’arrête au plan. Le feu vert déclenche l’exécution. |
| Chantier transversal sans parcours adéquat | `figure-it-out` définit des phases vérifiables adaptées au problème. |
| Suivre une PR | `babysit` suit les contrôles et les discussions. La politique de fusion reste distincte. |

## Exemple de feature à plusieurs étapes

Pour ajouter un filtre « Décisions en attente », le responsable trace le trajet des données, choisit le modèle puis identifie les prérequis, les tâches indépendantes, les écritures partagées et la plus petite décomposition utile. Une fois le contrat fixé, il peut déléguer des parties distinctes. Les modifications concurrentes du même état demandent une coordination explicite.

<figure class="doc-flow">
<figcaption>Le contrat est fixé avant de répartir le travail</figcaption>
<ol>
  <li><strong>Définir le filtre</strong><span>Suis les données et définis ce qu’est une décision en attente.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Travailler en parallèle</strong><span>API : filtre et tests de la requête. Web : sélection et rendu de la liste.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Vérifier ensemble</strong><span>Teste la liste vide et la résolution depuis un autre onglet.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Livrer</strong><span>Enregistre la revue et les preuves sur le commit qui réunit les changements.</span></li>
</ol>
</figure>

Tester une liste vide, une décision en attente puis sa résolution depuis un autre onglet. Le filtre doit se mettre à jour et les autres alertes doivent rester accessibles. Préparer de petits commits vérifiables. Changer de runtime reprend le plan enregistré. Une nouvelle demande sur une revue existante repasse par le routeur.

## Correction de bug

> Utilise Kiros pour corriger l’export vide. Livre seulement un patch et explique le cas limite.

Une fois le résultat prêt, `kiros patch ID > export.patch` écrit le patch.

## Investigation ou prototype ?

Pour une investigation, conserve l’environnement, les tentatives de reproduction et les incertitudes. Pour un prototype, fixe la question et l’observation qui permettra de trancher. Décide ensuite si l’expérience mérite une implémentation en production.

## Planification en plusieurs phases

Liste les livrables, fichiers partagés, branches de départ, dépendances et checks d’acceptation de chaque phase. Examine le plan avant de lancer les responsables. Un plan avec de nombreuses étapes et une validation commune peut rester dans un objectif.

[Triage et choix du playbook](routing.md) · [Objectifs, workers et étapes](objectives.md) · [Initiatives et révisions du plan](initiatives.md) · [Mémoire du projet et consignes privées](memory.md)
