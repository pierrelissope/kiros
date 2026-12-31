# Objectifs, workers et étapes

| Unité | Ce qu’elle représente | Exemple |
| --- | --- | --- |
| Demande | Intention d’origine | Réduire le bruit dans l’inbox |
| Étape | Action vérifiable dans un objectif | Rejouer deux fois le même événement |
| Sous-agent | Travail délégué par le responsable | Vérifier le rendu mobile |
| Objectif | Résultat qu’on peut accepter séparément | Dédupliquer les alertes |
| PR | Unité de livraison Git | Intégrer le nouveau modèle |
| Initiative | Résultat commun à plusieurs objectifs | Refaire les notifications |

**Plusieurs étapes.** Une seule personne responsable peut reproduire, corriger, tester et présenter un doublon dans un même objectif. Le nombre de fichiers ou d’étapes ne suffit pas à justifier plusieurs objectifs.

**Plusieurs phases.** Séparer les résultats lorsque les responsabilités, les approbations ou les intégrations sont indépendantes. Le plan précise les fichiers partagés, les branches de départ, les critères, les preuves et l’ordre d’intégration. Deux PR indépendantes peuvent partir de la branche cible. Empiler une PR sur une autre quand elle dépend de son code.

La méthode s’inspire de [Pstack](https://github.com/cursor/plugins/tree/398a4386fc824cb5e5aa538b156fccc93c73857a/pstack), distribué sous licence MIT avec ses adaptations Kiros. Le routeur `poteto-mode` choisit un parcours. Kiros conserve le choix, les étapes, les dépendances et les autorisations.

## Workers et sous-agents

Le responsable planifie l’objectif et choisit quand déléguer. Un worker est une session liée. Un sous-agent peut vérifier une étape sans créer d’objectif. Sépare les objectifs si tu veux valider, isoler ou livrer les résultats indépendamment.

Kiros crée les nouveaux worktrees des objectifs et des reviewers sous `$XDG_STATE_HOME/kiros/worktrees`, ou sous `~/.local/state/kiros/worktrees` par défaut. Chaque clone a son propre répertoire. Les worktrees existants reprennent à leur emplacement actuel. Utilise `git worktree list` pour voir les chemins enregistrés.

Consulte le plan avec `kiros show ID`. Relie un terminal Herdr existant avec `kiros attach ID NAME herdr TERMINAL`. Cette commande enregistre la session. Le responsable garde la coordination des modifications.

## Étapes et plan d’exécution

<figure class="doc-flow">
<figcaption>Le contrat est fixé avant de répartir le travail</figcaption>
<ol>
  <li><strong>Définir le filtre</strong><span>Suis les données et définis ce qu’est une décision en attente.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Travailler en parallèle</strong><span>API : filtre et tests de la requête. Web : sélection et rendu de la liste.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Vérifier ensemble</strong><span>Teste la liste vide et la résolution depuis un autre onglet.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Livrer</strong><span>Enregistre la revue et les preuves sur le commit qui réunit les changements.</span></li>
</ol>
</figure>

Pendant le cadrage, `kiros show ID` affiche `framing` et le playbook dès que l’agent l’a choisi. L’agent publie un titre court avec les premières étapes. La file affiche ce titre avec la progression. Ouvre l’objectif pour retrouver la demande complète. Pour un backend de back-office, tu pourrais voir ceci pendant l’exécution.

```text
Playbook: feature · 1/4 steps
  [done] contrat · Définir les routes · Schéma relu
  [blocked] routes · Implémenter les routes · decision …
  [running] types · Générer les types du client
  [blocked] tests · Tester les permissions · needs routes · decision …
```

Ici, la question sur les rôles bloque `routes` et, par dépendance, `tests`. Le worker qui génère les types peut continuer. Une réponse dans l’inbox lève le blocage correspondant. Les tests peuvent commencer une fois les routes terminées. `kiros list` affiche le compteur pour chaque objectif. `kiros wait ID routes` permet à une session en cours d’attendre cette étape précise.

L’agent peut préciser le plan au fil de ses découvertes. Les étapes terminées conservent leur preuve et restent consultables après un passage de relais.

[Dépendances et décisions](dependencies.md) · [Piloter un objectif](coordination.md)
