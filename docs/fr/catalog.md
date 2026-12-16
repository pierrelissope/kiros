# Catalogue des playbooks

Vérifie ta version avec `kiros playbook`. Utilise `kiros playbook feature` pour localiser un fichier. Les trois rôles Kiros exigent une affectation. Un playbook seul ne donne aucune autorisation de merge.

| Playbook | Utilisation |
| --- | --- |
| `kiros-triage` | Qualifier une demande et consigner les preuves |
| `kiros-coordinator` | Suivre le plan jusqu’à la QA finale |
| `kiros-review` | Évaluer indépendamment une version attribuée |
| `feature` | Livrer une évolution selon les critères d’acceptation |
| `bug-fix` | Reproduire un défaut et vérifier le correctif |
| `investigation` | Répondre à une question en lecture seule |
| `prototype` | Tester un choix de conception avec un essai jetable |
| `multi-phase-plan` | Planifier plusieurs livraisons et leurs dépendances |
| `refactoring` | Changer la structure en conservant le comportement |
| `perf-issue` | Mesurer le ralentissement et vérifier le gain |
| `visual-parity` | Comparer le rendu à une référence fixe |
| `runtime-forensics` | Diagnostiquer un processus en cours |
| `trace-forensics` | Analyser une trace enregistrée |
| `eval` | Concevoir et exécuter une évaluation |
| `hillclimb` | Itérer sur une métrique avec des expériences |
| `authoring-a-skill` | Créer ou adapter un skill |
| `autonomous-run` | Définir et atteindre une condition de fin |
| `autopilot-full` | Coordonner les responsables de PR jusqu’à la livraison |
| `autopilot-stack` | Préparer une pile de PR sans les merger |
| `opening-a-pr` | Préparer une pull request |
| `babysit` | Suivre les checks et les reviews en attente |
| `shipping` | Vérifier la séquence des PR avant intégration |
| `pause-safely` | Préparer un checkpoint pour la reprise |
| `session-pickup` | Repartir des preuves de la session précédente |
| `worktree-cleanup` | Examiner les worktrees et les ressources des simulateurs |

[Routing et Poteto Mode](workflows.md) · [PR, risque et merge automatique](merge.md)
