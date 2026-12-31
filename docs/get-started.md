# Get started

Install Kiros, configure your project with an agent, then save your first report. You’ll need Git, Bun and a repository with at least one commit on macOS or Linux.

## Install Kiros

```sh title="Terminal"
bun add --global github:pierrelissope/kiros
kiros install-skills
kiros --version
```

If the shell can’t find `kiros`, add the directory from `bun pm bin -g` to your PATH. For a standalone binary, clone Kiros and run `./install.sh` in that clone.

`kiros install-skills` registers Kiros, the feature review skill and the bundled Pstack router for Claude Code and Codex. Start a new agent session after installing so it discovers the skills. Use `kiros playbook` or `kiros skill` to list the installed catalog. `kiros playbook feature` prints the path to the playbook.

Sign in to Claude Code or Codex to use the guided setup. If you also want Kiros to launch agents, install [Herdr Core](https://herdr.dev/core/) and check that `hc --version` works in the same terminal. Guided setup, the queue, Inbox and reviews work without Herdr.

## Configure your project

Open an agent session in the repository you want to configure. Enter the prompt for your agent inside that session.

- In Claude Code, enter `/kiros Set up Kiros for this project.`
- In Codex, enter `$kiros Set up Kiros for this project.`

The agent checks the installation and reads the project’s scripts, CI, contribution rules and existing Kiros memory. It proposes checks and practices, asks about choices it can’t infer, and shows what it would save. Choose **Git** to share `.kiros/` with the team or **Local** to keep it in this clone. Review the proposal before you approve any writes or smoke checks.

The agent runs approved checks with known local targets in a clean worktree. Its summary distinguishes what ran, what it learned from the repository, what it skipped and what was blocked. It can suggest project improvements for you to choose from.

To revisit setup, use the same prompt. The agent starts from your saved configuration and memory and shows any proposed changes before applying them.

### Configure by hand

Run `kiros setup` for the manual prompts. Add the checks you use before merging, including any dependency setup needed in a clean worktree. Link local test and fixture guides from `.kiros/README.md`.

- **Git** is the default for new projects. Commit `.kiros/` to share the practices and guides.
- **Local** keeps clone-specific material in this clone. Use `kiros setup --local` to keep the directory ignored and copy its contents into new Kiros worktrees.

If Git already tracks `.kiros/`, `git rm -r --cached -- .kiros` removes it from the index while keeping the files on disk. Commit the removal before enabling local mode. Previous commits still have the old contents. To share the directory again, run `kiros setup --versioned` and review what you stage. [Project memory and private practices](how-it-works.md)

## Open the factory

Run `kiros web` and open the printed loopback address. Keep the terminal open while using the client. Use `kiros web --port 8080` for a stable bookmark. Ctrl+C stops the web server and leaves the project’s records on disk.

### Send a request

Press `n` or choose **New objective**. Describe the request and include any requirements and earlier decisions. To choose Codex or Claude for triage, open **Advanced options**. Paste a screenshot with Ctrl+V or Cmd+V, or use **Attach files**. [File limits and sharing rules](orchestration.md#use-private-attachments)

Choose **Create objective**. Follow the work from its row in **Objectives**. If Kiros proposes several sub-objectives, review the plan on that same page. Clear **Start work automatically after triage** if you want to launch a single objective yourself. To skip triage, choose **Advanced options**, then **Direct objective** and **Add to queue**. In the queued objective, open **Objective actions** to add prerequisites. Choose **Launch agent** when the objective is ready to start.

### Read decisions and reviews

**Inbox** groups decisions, proposed practices and notices. Choose an option or write an answer to resolve a decision. **Add context** on the objective leaves the decision pending. **Ask Question** opens a private side conversation with the owner and can use up to five recent exchanges. [Decide from the inbox](coordination.md#decide-from-the-inbox)

Open a saved review to read the HTML or Markdown, inspect check output or download the patch. Use **Open full page** to read the HTML in its own tab and **Download HTML** to keep an offline copy. On the latest eligible review, **Mark as done** records your acceptance. Publishing and merging a PR are separate actions.

### Find or stop work

Use **⌘K** on macOS or **Ctrl+K** to search and `?` for keyboard shortcuts. On an objective, expand **Worker sessions** to see registered sessions and Herdr terminals. Closing the terminal view leaves the worker running. Open **Workspace tools**, then **Settings**, to manage **Private practices** or enable a sound for new escalations.

Open **Objective actions** to stop or delete an objective. Use **Stop objective** to end a Kiros owner’s work and keep the objective readable. Stopping is final. **Delete objective** removes the objective and reviews from Kiros. Both operations preserve its Git checkout.

## Get your first result

Try a direct objective with this request.

> Find how this project runs its tests. Deliver a report with the command and where it is defined.

Use **Launch agent**, or run `kiros start ID` and work with an open agent from the printed checkout. After delivery, open the review from the queue. In a terminal, use `kiros list` to find the ID, then `kiros review ID` to read the report, verified commit and check results. [Run the same exercise in a terminal](examples.md#deliver-a-report-from-the-terminal)

If the report leaves out a prerequisite, ask for it in a [follow-up](artifacts.md) on that version. Compare the updated report with the original before you choose **Mark as done**.

## Update Kiros

`kiros update` or `kiros upgrade` installs the latest official `main` build and its matching web client and skills. If the running installed web server supports live updates, it keeps the same address. An active terminal connection or open dialog can delay the browser refresh.

Automatic checks start disabled. Use `kiros update --auto` to opt in or `kiros update --no-auto` to turn them off. The installed web server checks roughly every five minutes. Without a running server, CLI activity checks at most once a day.

For an older release without `update`, reinstall with the original command. If you built a standalone binary, run `git pull --ff-only && ./install.sh` in your Kiros clone on `main`.

## Troubleshoot first-run issues

| Symptom | Check |
| --- | --- |
| The shell can’t find Kiros | Compare `bun pm bin -g` with PATH, then run `kiros --version` in the terminal that will start Web or Herdr. |
| The agent doesn’t offer the Kiros skill | Run `kiros install-skills`, then open a new session. Check for `~/.claude/skills/kiros/SKILL.md` in Claude Code or `~/.agents/skills/kiros/SKILL.md` in Codex. |
| The sandbox blocks `project.inspect` | Allow Kiros to initialize its metadata in Git’s common directory through the agent’s permission prompt, if available. Without that permission, setup stops at discovery. |
| A queued objective won’t launch | Read `kiros show ID` for prerequisites. Check Herdr and sign-in for the selected runtime. Use `kiros start ID` when you only need a checkout. |
| A check passes locally and fails at finish | Inspect the saved check output. Add the setup steps needed in a fresh checkout, then verify the committed result again. |
| A published PR looks stale | Check which review version you opened and whether the web server can use your authenticated `gh` profile. |
