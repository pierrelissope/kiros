# Get started

Install Kiros, set your project’s checks, then save a read-only report. You’ll need Git, Bun and a repository with at least one commit on macOS or Linux.

## Install Kiros

```sh title="Terminal"
bun add --global github:pierrelissope/kiros
kiros install-skills
kiros --version
```

If the shell can’t find `kiros`, add the directory from `bun pm bin -g` to your PATH. For a standalone binary, clone Kiros and run `./install.sh` in that clone.

`kiros install-skills` registers Kiros, the feature review template and the bundled Pstack router for Claude Code and Codex. Use `kiros playbook` or `kiros skill` to list the installed catalog. `kiros playbook feature` prints the path to the playbook.

Install [Herdr Core](https://herdr.dev/core/) and sign in to Claude Code or Codex if you want Kiros to launch an owner. Check that `hc --version` works from the same environment. You can also use an agent that’s already open. `kiros start ID` prepares its worktree, and the queue, Inbox and reviews work without Herdr.

## Update Kiros

`kiros update` or `kiros upgrade` installs the latest official `main` build and its matching web client and skills. If the running installed web server supports live updates, it keeps the same address. An active terminal connection or open dialog can delay the browser refresh.

Automatic checks start disabled. Use `kiros update --auto` to opt in or `kiros update --no-auto` to turn them off. The installed web server checks roughly every five minutes. Without a running server, CLI activity checks at most once a day.

For an older release without `update`, reinstall with the original command. If you built a standalone binary, run `git pull --ff-only && ./install.sh` in your Kiros clone on `main`.

## Configure your project

Run `kiros setup` from the repository you want to work on. Add the checks you use before merging, including dependency installation if the worktree starts empty. Link local test and fixture instructions from `.kiros/README.md`.

- **Git** is the default. Commit `.kiros/` to share the practices and guides.
- **Local** is for clone-specific material. Use `kiros setup --local` to keep the directory ignored and copy its contents into new Kiros worktrees.

If Git already tracks `.kiros/`, `git rm -r --cached -- .kiros` removes it from the index while keeping the files on disk. Commit the removal before enabling local mode. Previous commits still have the old contents. To share the directory again, run `kiros setup --versioned` and review what you stage. [Project memory and private practices](how-it-works.md)

## Open the factory

Run `kiros web` and open the printed loopback address. Keep the terminal open while using the client. Use `kiros web --port 8080` for a stable bookmark. Ctrl+C stops the web server and leaves the project’s records on disk.

### Send a request

Press `n` or choose **New request**. Describe the request, include any requirements and earlier decisions, and choose Codex or Claude. Paste a screenshot with Ctrl+V or Cmd+V, or use **Attach files**. [File limits and sharing rules](orchestration.md#use-private-attachments)

Choose **Submit and start triage**, then follow the request in **Initiatives**. Clear **Start work automatically after triage** if you want to launch a single objective yourself. To skip triage, choose **Advanced options**, then **Direct objective** and **Add to queue**. Open the queued item to set prerequisites or choose **Launch agent**.

### Read decisions and reviews

**Inbox** groups decisions, proposed practices and notices. Choose an option or write an answer to resolve a decision. **Add context** on the objective leaves the decision pending. **Ask Question** opens a private side conversation with the owner and can use up to five recent exchanges. [Decide from the inbox](coordination.md#decide-from-the-inbox)

Open a saved review to read the HTML or Markdown, inspect check output or download the patch. Use **Open full page** to read the HTML in its own tab and **Download HTML** to keep an offline copy. On the latest eligible review, **Mark as done** records your acceptance. Publishing and merging a PR are separate actions.

### Find or stop work

Use **⌘K** on macOS or **Ctrl+K** to search and `?` for keyboard shortcuts. **Workers** links to registered sessions and Herdr terminals. Closing the terminal view leaves the worker running. In **Settings**, you can manage **Private practices** or enable a sound for new escalations.

Use **Stop objective** to end a Kiros owner’s work and keep the objective readable. Stopping is final. **Delete objective** removes the objective and reviews from Kiros. Both operations preserve its Git checkout.

## Get your first result

Try a direct objective with this request.

> Find how this project runs its tests. Deliver a report with the command and where it is defined.

Use **Launch agent**, or run `kiros start ID` and work with an open agent from the printed checkout. After delivery, open the review from the queue. In a terminal, use `kiros list` to find the ID, then `kiros review ID` to read the report, verified commit and check results. [Run the same exercise in a terminal](examples.md#deliver-a-report-from-the-terminal)

## Troubleshoot first-run issues

| Symptom | Check |
| --- | --- |
| The shell can’t find Kiros | Compare `bun pm bin -g` with PATH, then run `kiros --version` in the terminal that will start Web or Herdr. |
| A queued objective won’t launch | Read `kiros show ID` for prerequisites. Check Herdr and sign-in for the selected runtime. Use `kiros start ID` when you only need a checkout. |
| A check passes locally and fails at finish | Inspect the saved check output. Add the setup steps needed in a fresh checkout, then verify the committed result again. |
| A published PR looks stale | Check which review version you opened and whether the web server can use your authenticated `gh` profile. |
