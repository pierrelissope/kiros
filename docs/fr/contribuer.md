# Contribuer à Kiros

Pars d’un usage concret. Une pratique du projet ou un client de l’API suffisent souvent pour essayer une idée. Une modification du cœur concerne tous les clients.

## Lancer le projet

Crée un fork, clone-le, puis exécute ces commandes à la racine. Utilise Git et la version de Bun indiquée dans la [CI](https://github.com/pierrelissope/kiros/blob/main/.github/workflows/check.yml).

```sh
bun install --frozen-lockfile
bun src/cli.ts --help
bun run lint
bun run typecheck
bun test
bun run build
```

## S’orienter dans le code

- `src/core.ts` porte la file, la persistance et les opérations de l’API.
- `src/project.ts` configure le projet. `src/workspace.ts` gère les copies de travail et les vérifications.
- `src/review.ts` et `src/github.ts` produisent la revue et publient la PR.
- `src/cli.ts`, `src/server.ts` et `skills/kiros/SKILL.md` sont les points d’entrée de la CLI, du socket et de l’agent.

Pour la documentation, modifie le Markdown dans le README et les guides sous `docs/`. Lance `bun scripts/build-docs.ts` et ouvre `dist/docs/index.html` pour vérifier les deux langues.

## Proposer une modification

Dans une [issue](https://github.com/pierrelissope/kiros/issues), décris la demande, ce que tu as essayé et le résultat obtenu. Dans une PR, explique le changement visible, les vérifications effectuées et les fichiers à relire. Un test de régression permet de montrer le cas précis corrigé.

Kiros est distribué sous [licence MIT](../../LICENSE).
