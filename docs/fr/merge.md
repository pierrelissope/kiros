# PR, risque et merge automatique

La validation d’une review, le statut GitHub et l’autorisation de merge répondent à trois questions différentes.

1. Lis `result.get`. Vérifie la base et le commit enregistrés, le niveau de risque, les motifs et la décision. Si la classification échoue, examine le diff manuellement.
2. Consulte `project.riskPolicy`. Par défaut, le clone utilise `observe` avec `mergeBelow: null`. Un seuil de 3 rend les niveaux 1 et 2 éligibles, sous réserve des niveaux désactivés et des validations humaines obligatoires.
3. Regarde le statut GitHub. Même pour une PR éligible, il faut une demande via `result.merge` et les checks GitHub. Si la branche a changé, compare son commit au résultat enregistré avant de réessayer.

Une PR mergée peut débloquer une dépendance `merged`. La QA finale exige encore des preuves sur la cible. [Politique de risque et demande de merge](api.md#configurer-la-politique-de-risque)

[Reviews indépendantes et arbitrage](reviews.md) · [QA finale sur la branche cible](qa.md)
