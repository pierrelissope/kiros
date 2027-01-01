# Get started

Install Kiros once on macOS or Linux. Then configure each project in its own Git repository. The repository needs at least one commit.

## Install Kiros

### With Bun

```sh title="Terminal"
bun add --global github:pierrelissope/kiros
kiros install-skills
kiros --version
```

If your shell can’t find `kiros`, add the directory from `bun pm bin -g` to your PATH.

### With a standalone binary

Use Bun or Node.js with npm and npx. Run these commands outside your project. The script installs the binary in `~/.local/bin` and registers the skills.

```sh
git clone https://github.com/pierrelissope/kiros.git
(cd kiros && ./install.sh)
export PATH="$HOME/.local/bin:$PATH"
kiros --version
```

Add the `export` line to your shell profile to keep this path in new terminals.

### Browse playbooks

Run `kiros playbook` to list the available workflows. To read the guide for a new feature, open the file that `kiros playbook feature` points to.

### Choose how to run agents

Both installations register skills for Codex and Claude Code. Check that `kiros skill kiros` prints a path, then open a fresh session in **your project**.

- **With an open agent**, you can configure the project, prepare an objective and read reviews without Herdr.
- **To launch triage and agents from Kiros**, install [Herdr Core](https://herdr.dev/core/). Check `hc --version` in the terminal that will start Kiros and sign in to your chosen agent CLI.

> **Agent access.** Kiros launches owners with command confirmations disabled. Codex also runs without its sandbox. A worktree separates Git changes. Use an isolated environment to limit system access.

## Configure your project

Enter the prompt in the agent session.

- In Claude Code, enter `/kiros Set up Kiros for this project.`
- In Codex, enter `$kiros Set up Kiros for this project.`

The agent checks the installation and reads the project’s scripts, CI, contribution rules and existing Kiros memory. It proposes checks and practices, asks about choices it can’t infer, and shows what it would save. Choose **Git** to share `.kiros/` with the team or **Local** to keep it in this clone. Review the proposal before you approve any writes or smoke checks.

The agent runs approved checks with known local targets in a clean worktree. Its summary distinguishes what ran, what it learned from the repository, what it skipped and what was blocked. It can suggest project improvements for you to choose from.

To revisit setup, use the same prompt. The agent starts from your saved configuration and memory and shows any proposed changes before applying them.

### Configure by hand

Run `kiros setup`. Choose where to store the settings, then keep, replace or clear the checks. To replace them, enter `replace`, type one command per line in execution order and finish with an empty line. Include dependency installation if a fresh checkout needs it. Review the instructions and routine decisions the agent may make before saving.

Kiros saves the settings in `.kiros/factory.json` and creates `.kiros/README.md` if missing. Link your project guides there. The `--local` and `--versioned` flags set storage directly and skip the prompts.

- **Git** is the default for new projects. Commit `.kiros/` to share the practices and guides.
- **Local** keeps clone-specific material in this clone. Use `kiros setup --local` to keep the directory ignored and copy its contents into new Kiros worktrees.

If Git already tracks `.kiros/`, `git rm -r --cached -- .kiros` removes it from the index while keeping the files on disk. Commit the removal before enabling local mode. Previous commits still have the old contents. To share the directory again, run `kiros setup --versioned` and review what you stage. [Project memory and private practices](how-it-works.md)

## Open the factory

Run `kiros web` and open the printed address. Keep this terminal open. Run the same command in another repository to [reuse the server](web.md). Ctrl+C in the first terminal stops the server for all projects. Each repository keeps its data.

### Send a request

In **Objectives**, choose **New objective** or press `n`. Describe the outcome you want. Use **Attach files** or paste a screenshot with Ctrl+V or Cmd+V.

- **With Herdr**, check **Advanced options → Triage runtime**. Kiros selects Codex by default. Choose **Claude** here if that’s your agent. Clear **Start work automatically after triage** to decide when implementation starts. **Create objective** still launches triage.
- **Without Herdr**, choose **Advanced options → Direct objective → Add to queue**. [Continue with your open agent](#get-your-first-result).

In **Objectives**, expand your original request to see the sub-objectives and their dependencies. Open the parent to approve the plan. **Needs you** shows decisions and failed checks. **Waiting** shows what blocks the work.

### Read decisions and reviews

**Inbox** groups decisions, proposed practices and notices. Choose an option or write an answer to resolve a decision. **Add context** on the objective leaves the decision pending. **Ask Question** opens a private side conversation with the owner and can use up to five recent exchanges. [Decide from the inbox](coordination.md#decide-from-the-inbox)

Open a saved review to read the HTML or Markdown, inspect check output or download the patch. Use **Open full page** to read the HTML in its own tab and **Download HTML** to keep an offline copy. On the latest eligible review, **Mark as done** records your acceptance. Publishing and merging a PR are separate actions.

### Find or stop work

Use **⌘K** on macOS or **Ctrl+K** to search and `?` for keyboard shortcuts. On an objective, expand **Worker sessions** to see registered sessions and Herdr terminals. Closing the terminal view leaves the worker running. Open **Workspace tools**, then **Settings**, to manage **Private practices** or enable a sound for new escalations.

Open **Objective actions** to stop or delete an objective. Use **Stop objective** to end a Kiros owner’s work and keep the objective readable. Stopping is final. **Delete objective** removes the objective and reviews from Kiros. Both operations preserve its Git checkout.

## Get your first result

Enter this request in **New objective**.

> Find how this project runs its tests. Deliver a report with the command and where it is defined.

Choose **Advanced options → Direct objective → Add to queue**. Then choose how to start.

- **With Herdr**, open the objective and choose **Launch agent**.
- **Without Herdr**, run `kiros list` in a second terminal in the project. Replace `ID` with the printed identifier and run `kiros start ID`. This prepares the checkout. Ask your open agent to “Use the Kiros skill to resume objective ID in the printed checkout and save the report.” [Try a terminal example without an agent](examples.md#deliver-a-report-from-the-terminal)

Open the report in **Objectives → In review** and check the suggested command. If a prerequisite is missing, [request a correction](artifacts.md) on that version. Choose **Mark as done** to accept the result.

## Check merge eligibility

Open **Workspace tools → Settings → Edit merge rules**. By default, every PR requires human review. Select **New tests and exact renames** in **Observation** mode to try the rules without merging. [Configure automatic merge](merge.md)

## Update Kiros

`kiros update` or `kiros upgrade` installs the latest official `main` build and its matching web client and skills. If the running installed web server supports live updates, it keeps the same address. An active terminal connection or open dialog can delay the browser refresh.

Automatic checks start disabled. Use `kiros update --auto` to opt in or `kiros update --no-auto` to turn them off. The installed web server checks roughly every five minutes. Without a running server, CLI activity checks at most once a day.

For an older release without `update`, reinstall with the original command. If you built a standalone binary, run `git pull --ff-only && ./install.sh` in your Kiros clone on `main`.

## Troubleshoot first-run issues

| Symptom | Check |
| --- | --- |
| The shell can’t find Kiros | Check PATH for the directory from `bun pm bin -g` or `~/.local/bin`, then run `kiros --version` in the terminal that will start Web or Herdr. |
| The agent doesn’t offer the Kiros skill | Run `kiros install-skills`, then open a new session. Check for `~/.claude/skills/kiros/SKILL.md` in Claude Code or `~/.agents/skills/kiros/SKILL.md` in Codex. |
| The sandbox blocks `project.inspect` | Allow Kiros to initialize its metadata in Git’s common directory through the agent’s permission prompt, if available. Without that permission, setup stops at discovery. |
| A queued objective won’t launch | Read `kiros show ID` for prerequisites. Check Herdr and sign-in for the selected runtime. Use `kiros start ID` when you only need a checkout. |
| A check passes locally and fails at finish | Inspect the saved check output. Add the setup steps needed in a fresh checkout, then verify the committed result again. |
| A published PR looks stale | Check which review version you opened and whether the web server can use your authenticated `gh` profile. |
