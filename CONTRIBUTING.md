# Contribute to Kiros

Start with a workflow you want to improve. If a change can live in repository practices or a client, try it there first. Changes to the core affect every client.

## Run a checkout

Fork the repository for your changes, clone your fork, and run these commands from its root. Use Git and the Bun version in the [CI workflow](https://github.com/pierrelissope/kiros/blob/main/.github/workflows/check.yml).

```sh
bun install --frozen-lockfile
bun src/cli.ts --help
bun run lint
bun run typecheck
bun test
bun run build
```

## Find the right file

| Change | Start in |
| --- | --- |
| Queue, persistence or API dispatch | `src/core.ts` |
| Setup and project practices | `src/project.ts` |
| Checkouts and verification | `src/workspace.ts` |
| Review artifacts and PR publishing | `src/review.ts` and `src/github.ts` |
| Terminal, local socket or agent behavior | `src/cli.ts`, `src/server.ts` or `skills/kiros/SKILL.md` |
| Documentation | `README.md`, `docs/` and `scripts/build-docs.ts` |

For documentation changes, build both languages with `bun scripts/build-docs.ts` and open `dist/docs/index.html`. Pages publishes from the same Markdown on pushes to main.

## Share a change

[Open an issue](https://github.com/pierrelissope/kiros/issues) with what you tried, the expected result and what happened. For a pull request, explain the user-visible change, how you verified it and which files deserve review. Include a regression test when it captures the failure you fixed.

Kiros is distributed under the [MIT license](LICENSE).
