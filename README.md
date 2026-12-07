# Kiros

Kiros gives your coding agent a queue of objectives, a separate Git checkout for each job, and a reviewable result. Your repository defines how the work happens. Ask for a patch, a report or a draft PR.

## Start in your repository

Install once on macOS or Linux with Git and either Bun or npm available.

```sh
curl -fsSL https://raw.githubusercontent.com/pierrelissope/kiros/main/install.sh | sh
```

From a clone of this version, run `./install.sh`. The installer builds a standalone executable in `~/.local/bin` and registers one skill for Codex and Claude Code. Make sure that directory is on your agent’s PATH.

Open your agent in a Git repository and say **“Configure Kiros here.”** It asks about your usual checks, how you like to work and which delivery you prefer. You can also use `kiros setup` in a terminal. Commit `.kiros/factory.json` to share those practices.

Then try **“Use Kiros to fix the export that crashes on an empty list. Open a draft PR.”** Your current agent follows the repository’s practices, delegates if useful, and returns a review artifact with links into the code and the observed checks. For a PR, the description contains that artifact and its verified commit. Publishing requires a GitHub origin, Git push access and an authenticated GitHub CLI.

To queue something for later, say **“Add an objective to investigate slow exports and give me a report.”** You can reopen the queue from another session or client.

## Build your factory

- Change practices and check commands in `.kiros/factory.json`. Reference your own playbooks in the instructions. Checks run in a fresh checkout. Include any dependency preparation they need.
- Use `kiros --help` for terminal commands. The CLI and the agent skill use the same [local API](docs/api.md).
- Add tools that read results, publish artifacts or group recurring friction. Kiros keeps SQLite state and objective worktrees in your Git common directory, outside tracked files.
- If you already use the Python v2 factory, see [existing installations](docs/v2.md).

Develop with `bun install --frozen-lockfile`, `bun run lint`, `bun run typecheck` and `bun test`.
