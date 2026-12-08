# Get started

Take one of your projects from a question to a saved report. This guide covers the v3 alpha. You'll need macOS or Linux, Git, Bun, and a Git repository with at least one commit.

## Install Kiros

Install the CLI from the project's GitHub repository. The second command registers the Kiros and feature review skills for Codex and Claude Code.

```sh title="Terminal"
bun add --global github:pierrelissope/kiros
kiros install-skills
```

Run `kiros --version` to confirm your shell can find it. If needed, add the directory printed by `bun pm bin -g` to your PATH. If you use npm and want a standalone executable, clone the Kiros repository and run `./install.sh` inside that clone.

Installation registers `poteto-mode` as a native skill in Codex and Claude Code. When starting a new objective, Kiros begins the message with `$poteto-mode` or `/poteto-mode` for the chosen runtime. Both entries point to the router shipped with Kiros.

Kiros includes the pstack skills and playbooks. Run `kiros skill` or `kiros playbook` to list names. A command such as `kiros playbook feature` prints the absolute path to the Markdown file, even outside a repository. In another runtime that can read files, ask the agent to read the file printed by `kiros skill kiros`, then the one from `kiros skill poteto-mode`. The router includes Codex, Claude Code and portable runtime guides. Updating Kiros supplies the matching catalog.

**If Kiros will launch the agent**, install Herdr Core and check that `hc --version` works. `kiros run`, connecting to that terminal with `kiros open`, and `kiros handoff` use `hc`. Install and sign in to the Claude Code or Codex CLI you want to run. If you already have an agent open, `kiros start ID` prepares its checkout. The queue, plans, inbox and reviews all work without Herdr Core. [Install Herdr Core](https://herdr.dev/core/)

## Update Kiros

Run `kiros update` (or `kiros upgrade`) from any directory to install the latest commit on the official `main` branch and refresh the Claude Code and Codex skills.

Opt in with `kiros update --auto`. Using the CLI then triggers a background check at most once every 24 hours. Subsequent commands use the updated installation. Automatic updates start disabled. Turn them off with `kiros update --no-auto`.

If your version predates `update`, repeat the installation above once. For a standalone binary, run `git pull --ff-only && ./install.sh` in your Kiros clone on `main`.

## Configure your project

Open your agent in **your project's repository** and ask:

> Set up Kiros here. Walk me through the choices.

Choose the checks you already run and which routine decisions the agent may make. Setup also creates `.kiros/README.md`. Ask the agent “How do I test a feature from a fresh checkout here? Try the local workflow and add the useful links to the index.” You can also configure the project in a terminal with `kiros setup`.

Choose where to keep `.kiros/`:

- **Git (default).** Commit the directory to share practices and guides with everyone who clones the repository.
- **Local.** Run `kiros setup --local` in the project. Git ignores the directory. Each new Kiros objective gets a copy when it starts, including uncommitted guides.

If Git already tracks the directory, run `git rm -r --cached -- .kiros` and commit the removal before enabling local mode. This keeps the files on disk. Earlier commits still contain their previous versions. To share the directory again, run `kiros setup --versioned`, review the files and commit the ones you want to share.

Use `kiros --help` to see the available terminal commands.

## Get your first result

> Use Kiros to find how this project runs its tests. Give me a report with the command and where it is defined.

The agent works in a separate checkout and saves its findings. From the project root, run `kiros list`. Copy the objective ID from the first column and run `kiros review ID`, replacing `ID` with that value. You'll see the report, the commit it describes and the checks Kiros ran.

To try the same path entirely in a terminal, follow the [worked example](examples.md). To change how the next objective runs, see [How it works](how-it-works.md).

[Launch Claude or Codex, follow workers and answer the inbox](coordination.md).
