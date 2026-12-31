# Initiatives et révisions du plan

Dans Kiros Web, une initiative apparaît comme un objectif qui regroupe plusieurs sous-objectifs. Dans **Objectives**, déplie la ligne pour suivre chaque partie. Ouvre le parent pour retrouver ta demande, examiner la branche cible et les dépendances, puis valider le plan.

<figure class="doc-flow">
<figcaption>Une initiative relie des objectifs autonomes</figcaption>
<ol>
  <li><strong>Opérateur</strong><span>Approuve une révision du plan et tranche les décisions produit.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Coordinateur</strong><span>Suit les dépendances, demande des corrections ciblées et vérifie la livraison globale.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Responsables d’objectif</strong><span>Chacun planifie et vérifie son travail. Si c’est requis, un reviewer indépendant examine la version enregistrée.</span></li>
</ol>
</figure>

## Approuver le plan et lancer les agents

Une initiative attend toujours ton accord. Relis les objectifs, leurs critères, leurs dépendances et les commandes de **Target QA authorization**. Approuve la révision affichée en tête du plan. Tu peux autoriser les responsables et les reviewers à se lancer pour cette révision.

**Le coordinateur s’est arrêté ?** Ouvre **Plan controls**, puis choisis **Start or resume coordinator**. Il reprend à partir du dernier événement enregistré sans recréer les responsables déjà actifs.

**Un objectif reste en file ?** Vérifie ses prérequis, les autorisations et les places disponibles dans **Settings**. Par défaut, le projet prévoit deux places pour les responsables et une pour la review. Un coordinateur en attente ne prend pas de place de responsable.

Kiros attend une autorisation explicite quand il ne peut pas garantir l’absence de dépassement payant. Il conserve le runtime choisi. Une autorisation de lancement ne fixe aucun plafond de facturation chez le fournisseur.

## Réviser un plan en cours

Si le contrat de l’API change, identifie ses consommateurs avant de valider le nouveau plan. Conserve les preuves des objectifs indépendants. Réexamine ensemble l’API et l’UI qui en dépend. Enregistre le nouveau plan dans **Revise proposal** et retrouve les accords précédents dans **Plan revision history**. L’approbation initiale reste liée à sa révision.

Avec `initiative.get`, consulte la révision et les autorisations. Passe la révision lue à `initiative.propose`. Après validation, vérifie les objectifs concernés et autorise les commandes de QA pour cette révision. Si la révision est obsolète, relis le plan.

[Dépendances et décisions](dependencies.md) · [Décisions et validations](decisions.md)

## Vérifier le commit cible

Place les commandes de préparation avant les tests dans les `checks` du projet. Relis les commandes exactes quand tu autorises la QA cible. Kiros exécute les commandes configurées dans l’ordre, dans un checkout neuf du commit cible avec un répertoire personnel temporaire. Chaque commande distincte s’exécute une fois. Les scénarios d’acceptation restants s’exécutent ensuite dans le même checkout.

Si une commande du projet qui ne correspond à aucun scénario d’acceptation échoue, Kiros conserve la commande et sa sortie, ignore les commandes restantes et laisse l’initiative ouverte. Résous l’échec de la commande puis relance **Verify target commit**. Demande une correction produit quand un scénario d’acceptation a été exécuté et a échoué.
