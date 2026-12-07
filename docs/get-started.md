# Get started

Take one of your projects from a question to a saved report. This guide covers the v3 alpha. You'll need macOS or Linux, Git, Bun, and a Git repository with at least one commit.

## Install Kiros

Install the CLI from the project's GitHub repository. The second command registers the Kiros skill for Codex and Claude Code.

```sh title="Terminal"
bun add --global github:pierrelissope/kiros
kiros install-skills
```

Run `kiros --version` to confirm your shell can find it. If needed, add the directory printed by `bun pm bin -g` to your PATH. If you use npm and want a standalone executable, clone the Kiros repository and run `./install.sh` inside that clone.

**If Kiros will launch the agent**, install Herdr Core and check that `hc --version` works. `kiros run`, connecting to that terminal with `kiros open`, and `kiros handoff` use `hc`. Install and sign in to the Claude Code or Codex CLI you want to run. If you already have an agent open, `kiros start ID` prepares its checkout. The queue, plans, inbox and reviews all work without Herdr Core. [Install Herdr Core](https://herdr.dev/core/)

## Update Kiros

Run `kiros update` (or `kiros upgrade`) from any directory to install the latest commit on the official `main` branch and refresh the Claude Code and Codex skill.

Opt in with `kiros update --auto`. Using the CLI then triggers a background check at most once every 24 hours. Subsequent commands use the updated installation. Automatic updates start disabled. Turn them off with `kiros update --no-auto`.

If your version predates `update`, repeat the installation above once. For a standalone binary, run `git pull --ff-only && ./install.sh` in your Kiros clone on `main`.

## Configure your project

Open your agent in **your project's repository** and ask:

> Set up Kiros here. Walk me through the choices.

Choose the checks you already run, which routine decisions the agent may make and your usual delivery. Setup also creates `.kiros/README.md`. Ask the agent “How do I test a feature from a fresh checkout here? Try the local workflow and add the useful links to the index.” Commit the practices, index and linked guides to share them with new objectives. You can also answer the same setup questions in a terminal with `kiros setup`.

Use `kiros --help` to see the available terminal commands.

## Get your first result

> Use Kiros to find how this project runs its tests. Give me a report with the command and where it is defined.

The agent works in a separate checkout and saves its findings. From the project root, run `kiros list`. Copy the objective ID from the first column and run `kiros review ID`, replacing `ID` with that value. You'll see the report, the commit it describes and the checks Kiros ran.

To try the same path entirely in a terminal, follow the [worked example](examples.md). To change how the next objective runs, see [How it works](how-it-works.md).

[Launch Claude or Codex, follow workers and answer the inbox](coordination.md).
