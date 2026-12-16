# Contribuer à Kiros

Ce guide explique comment préparer une modification dans un clone local, lancer les vérifications et ouvrir une PR. Pour la doc, vérifie les pages en anglais et en français.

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

Si tu modifies les raccourcis du client web, installe Chromium avec `bunx playwright install chromium`, puis lance `bun run test:keyboard`. Le test ouvre une factory locale temporaire et vérifie la navigation, la saisie et le maintien du focus pendant une actualisation.

## S’orienter dans le code

- `src/core.ts` porte la file, la persistance et les opérations de l’API.
- `src/project.ts` configure le projet. `src/workspace.ts` gère les copies de travail et les vérifications.
- `src/review.ts` et `src/github.ts` produisent la revue et publient la PR.
- `web/` contient l’interface du client local. `src/web.ts` sert les fichiers et l’API du navigateur. `src/web-workers.ts` fournit les aperçus des terminaux.
- `src/cli.ts`, `src/server.ts` et `skills/kiros/SKILL.md` sont les points d’entrée de la CLI, du socket et de l’agent.

## Prévisualiser la documentation

Modifie les guides dans `docs/` et `docs/fr/`. La navigation se règle dans `mkdocs.yml`. Depuis la racine du dépôt, installe les outils de documentation dans un environnement Python et lance MkDocs.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r docs/requirements.txt
.venv/bin/python -m mkdocs serve
```

Ouvre l’adresse locale affichée. La commande `.venv/bin/python -m mkdocs build --strict` vérifie les deux langues. GitHub Pages publie le résultat après chaque push sur main.

Dans le navigateur, ouvre un lien profond sous `/kiros/`, change de langue et vérifie aussi une largeur mobile dans les deux thèmes.

## Proposer une modification

Dans une [issue](https://github.com/pierrelissope/kiros/issues), décris la demande, ce que tu as essayé et le résultat obtenu. Dans une PR, explique le changement visible, les vérifications effectuées et les fichiers à relire. Un test de régression permet de montrer le cas précis corrigé.

Kiros est distribué sous [licence MIT](https://github.com/pierrelissope/kiros/blob/main/LICENSE).
