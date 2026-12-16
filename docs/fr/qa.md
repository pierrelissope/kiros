# QA finale sur la branche cible

<figure class="doc-flow">
<figcaption>La QA finale vérifie le résultat sur la branche cible</figcaption>
<ol>
  <li><strong>Fixer la révision</strong><span>Note la branche et le commit exact qui contient les résultats attendus.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Lancer les checks autorisés</strong><span>Rejoue les scénarios combinés et les critères de la demande d’origine.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Clôturer ou corriger</strong><span>Clôture si les résultats sont probants. En cas d’échec, corrige, intègre et reteste. Si la preuve manque, garde la QA ouverte.</span></li>
</ol>
</figure>

Pour vérifier la déduplication sur le commit cible, émets deux fois la même alerte, vérifie qu’une seule entrée apparaît, réponds à la décision liée puis reconnecte-toi. Vérifie que le doublon ne revient pas après la migration. Garde la branche, le commit, le résultat attendu, les observations et les conditions qui restent à tester.

## Vérifier la branche cible

1. Relis les commandes du projet, de chaque objectif et du scénario combiné. Autorise-les pour la révision en cours. Un critère manquant, une commande modifiée ou une nouvelle révision suspend la QA.
2. Vérifie que les commits relus figurent dans l’historique de la branche cible locale. Si un squash a remplacé un commit, fais vérifier le résultat présent dans cet historique.
3. Clique sur **Verify target commit** ou laisse le coordinateur autorisé lancer les checks. Kiros conserve le commit, le résultat attendu et le résultat observé.

En cas d’échec, le chantier reste ouvert. Demande une correction ciblée, intègre-la et relance la vérification.

## Retrouver un échec

Lis `initiative.qaStatus` pour retrouver la tentative et le commit cible. Relie `initiative.correct` à cette tentative et à l’objectif concerné. Après intégration de la correction, relance `initiative.qa` sur la cible. Un check vert dans le worktree d’un responsable couvre uniquement son objectif.

[Initiatives et révisions du plan](initiatives.md) · [Coordinateur et exécution parallèle](coordinator.md)
