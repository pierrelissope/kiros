# PR, risque et merge automatique

La validation d’une review, le statut GitHub et l’autorisation de merge répondent à trois questions différentes.

## Configurer ce clone

Ouvre **Workspace tools → Settings → Edit pull request risk policy**. Un nouveau clone démarre en mode **Observation**, avec **Eligible risk levels** sur **None**. Pour tester la règle, choisis **Levels 1–2** et garde **Observation**. Vérifie les réglages enregistrés avec `kiros risk-policy show`.

Choisis **Automatic merge** pour autoriser la fusion des changements éligibles. Ce réglage seul ne déclenche aucune fusion. Après vérification, lance ou demande à l’agent de lancer `kiros merge ID PR METHOD` avec l’identifiant de l’objectif, le numéro de la PR GitHub et une méthode autorisée (`merge`, `squash` ou `rebase`). La PR doit être sortie du brouillon, à jour et avoir passé les vérifications. Consulte le résultat avec `kiros merge-history ID`. [Préparer la revue et les preuves](cli.md#orienter-les-pr-selon-leur-risque)

## Vérifier une PR

1. Lis `result.get`. Vérifie la base et le commit enregistrés, le niveau de risque, les motifs et la décision. Si la classification échoue, examine le diff manuellement.
2. Consulte `project.riskPolicy`. Par défaut, le clone utilise `observe` avec `mergeBelow: null`. Un seuil de 3 rend les niveaux 1 et 2 éligibles, sous réserve des niveaux désactivés et des validations humaines obligatoires.
3. Regarde le statut GitHub. Même pour une PR éligible, il faut une demande via `result.merge` et les checks GitHub. Si la branche a changé, compare son commit au résultat enregistré avant de réessayer.

Une PR mergée peut débloquer une dépendance `merged`. La QA finale exige encore des preuves sur la cible. [Politique de risque et demande de merge](api.md#configurer-la-politique-de-risque)

[Reviews indépendantes et arbitrage](reviews.md) · [QA finale sur la branche cible](qa.md)
