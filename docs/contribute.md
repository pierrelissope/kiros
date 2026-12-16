# Contribute to Kiros

Use this guide to preview a change in a local checkout, run the relevant checks and open a PR. For docs changes, check the site in English and French.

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

For web keyboard changes, install Chromium with `bunx playwright install chromium` and run `bun run test:keyboard`. The check opens a temporary local factory and exercises navigation, text entry, and focus during a live refresh.

## Find the right file

| Change | Start in |
| --- | --- |
| Queue, persistence or API dispatch | `src/core.ts` |
| Setup and project practices | `src/project.ts` |
| Checkouts and verification | `src/workspace.ts` |
| Review artifacts and PR publishing | `src/review.ts` and `src/github.ts` |
| Terminal, local socket or agent behavior | `src/cli.ts`, `src/server.ts` or `skills/kiros/SKILL.md` |
| Local web client, browser API and worker terminal previews | `web/`, `src/web.ts` and `src/web-workers.ts` |
| Documentation | `docs/` and `mkdocs.yml` |

## Preview the documentation

From the repository root, install the documentation tools in a Python virtual environment and start MkDocs.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r docs/requirements.txt
.venv/bin/python -m mkdocs serve
```

Open the local URL printed by MkDocs. Run `.venv/bin/python -m mkdocs build --strict` to check both languages. In the browser, follow a deep link under the `/kiros/` subpath, switch to its translated page and check a narrow viewport in both palettes. GitHub Pages publishes the site on pushes to main.

## Share a change

[Open an issue](https://github.com/pierrelissope/kiros/issues) with what you tried, the expected result and what happened. For a pull request, explain the user-visible change, how you verified it and which files deserve review. Include a regression test when it captures the failure you fixed.

Kiros is distributed under the [MIT license](https://github.com/pierrelissope/kiros/blob/main/LICENSE).
