# Règles de fusion automatique

Ouvre la revue Web ou lance `kiros review ID` pour voir si la PR est éligible à la fusion automatique et pourquoi. Un seul changement qui exige une revue humaine l’impose à toute la PR.

## Configurer ce clone

1. Ouvre **Workspace tools → Settings → Edit merge rules**. Un nouveau clone démarre en mode **Observation** avec **Eligible changes** sur **None**.
2. Choisis **New tests and exact renames** pour évaluer les PR qui contiennent de nouveaux tests, des renommages à contenu identique ou les deux. Garde **Observation** pour enregistrer les tentatives sans fusionner.
3. Dans **Human review paths**, ajoute les fichiers ou dossiers qui exigent toujours une revue humaine. Utilise des chemins exacts dans le dépôt, comme `tests/orders.test.ts` ou `tests/orders/`.
4. Vérifie les règles enregistrées avec `kiros risk-policy show`. Choisis **Automatic merge** uniquement si tu veux que Kiros exécute les demandes de fusion autorisées.

Après une mise à jour, Kiros conserve le mode et les chemins qui exigent une revue humaine. Les tests et renommages à contenu identique restent éligibles uniquement si les anciennes règles les autorisaient. Les exceptions pour les modifications de texte statique ne s’appliquent plus. Vérifie aussi les [réglages de revue indépendante](reviews.md).

## Vérifier une PR

Le nom d’un nouveau test JavaScript ou TypeScript doit se terminer par `.test` ou `.spec` avant l’extension. Une PR peut ajouter un test comme `tests/cart.test.ts`, renommer `docs/cart.md` en `docs/basket.md` sans modifier le contenu ou combiner les deux. Les fichiers source doivent garder leur dossier et leur extension. Kiros vérifie les deux chemins de chaque renommage.

Si la PR modifie aussi `src/cart.ts`, elle exige une revue humaine. Il en va de même pour les chemins sensibles comme `tests/auth.test.ts`, les copies, les suppressions, les changements binaires et les écarts que Kiros ne peut pas vérifier. Modifier ou renommer un test existant exige une revue humaine.

[Enregistre la revue HTML et les preuves](cli.md#verifier-la-fusion-automatique). Obtiens les revues requises et attends les contrôles GitHub. La PR doit être prête et à jour. Les protections de branche restent en vigueur.

Lance `kiros merge ID PR METHOD` avec l’identifiant de l’objectif, le numéro de PR GitHub et une méthode autorisée (`merge`, `squash` ou `rebase`). Consulte le résultat avec `kiros merge-history ID`. Une PR fusionnée peut débloquer une dépendance `merged`. La [QA finale](qa.md) exige encore des preuves sur la cible.

[Politique et demande de fusion](api.md#configurer-la-politique-de-fusion)
