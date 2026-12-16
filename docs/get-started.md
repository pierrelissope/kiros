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

Run `kiros update` (or `kiros upgrade`) from any directory to install the latest commit on the official `main` branch with its bundled web client and the Claude Code and Codex skills. A running installed web server switches to the new version on the same local address after active requests finish. An open tab picks up the new interface on its next refresh after you close any open dialog.

Opt in with `kiros update --auto`. The installed web server checks the official `main` branch about every five minutes, even without CLI activity. Servers sharing an installation share the check. Updates include the web interface, CLI and skills. While an interactive terminal is connected, the server continues serving its current version. Once all terminals disconnect, the tab waits for open dialogs to close before reloading at the same address. It restores filters, collapsed groups and scroll position. Herdr agents continue running.

Without a running web server, CLI use triggers a check at most once every 24 hours. Automatic updates start disabled. Turn them off with `kiros update --no-auto`.

If your version predates `update`, repeat the installation above once. For a standalone binary, run `git pull --ff-only && ./install.sh` in your Kiros clone on `main`.

## Configure your project

Open your agent in **your project's repository** and ask:

> Set up Kiros here. Walk me through the choices.

Choose the checks you already run and which routine decisions the agent may make. Setup also creates `.kiros/README.md`. Ask the agent “How do I test a feature from a fresh checkout here? Try the local workflow and add the useful links to the index.” You can also configure the project in a terminal with `kiros setup`.

Choose where to keep `.kiros/`:

- **Git (default).** Commit the directory to share practices and guides with everyone who clones the repository.
- **Local.** Run `kiros setup --local` in the project. Git ignores the directory. Each new Kiros objective gets a copy when it starts, including uncommitted guides.

If Git already tracks the directory, run `git rm -r --cached -- .kiros` and commit the removal before enabling local mode. This keeps the files on disk. Earlier commits still contain their previous versions. To share the directory again, run `kiros setup --versioned`, review the files and commit the ones you want to share.

Use `kiros --help` for the full command list. [Review, acceptance and follow-up commands](cli.md)

## Open the factory

Run `kiros web` from the project and open the displayed address on the same machine. For a stable bookmark use `kiros web --port 8080`. Keep that terminal open while using the client. Ctrl+C stops the web server. The project keeps its objectives and reviews.

Choose **New request** in the sidebar, press `n`, or select it in the search palette. Describe the request, choose Codex or Claude, and select **Submit and start triage**. You can also authorize one owner if the request fits a single objective. Follow the outcome in **Initiatives**.

To queue work directly, open **Advanced options** in **New request** and choose **Direct objective**. The queued objective includes the request text and any references, requirements, and prior decisions you entered. Choose a prerequisite if needed and select **Add to queue**. Open the queued objective and choose **Launch agent** when you are ready to start work via Herdr.

To end work on an objective, open it and choose **Stop objective**. Confirm to end its Kiros owner session. The objective moves to **Stopped**, where you can still read its plan and reviews. Stopping is final. To remove the objective and its reviews from the factory, choose **Delete objective** and confirm. You can also delete a queued or completed objective directly. Both actions preserve the Git checkout and any uncommitted changes.

**Inbox** collects decisions, notices and proposed practices for this project. When a decision offers choices, use **Choose an option** to select one or **Write an answer** to give your own. **Add context** saves an objective note and leaves the decision open. Kiros records your answer with its revision and the client displays the notification outcome. Return to the objective for its updated plan. For delivered work, open a review version to read its report, expand a check, download its patch or request a follow-up. To accept the latest passing review, choose **Mark as done** in the objective header. Acceptance records your decision in Kiros independently of merging a pull request.

In **All objectives**, click any group heading to collapse or expand the group. With the heading focused, press Enter or Space to toggle it. Each group keeps its own setting during live updates and filtering. After acceptance, **Done** shows objectives without a PR, **Open PRs** shows open PRs and their known wait reason, and **Merged** shows confirmed merges. **PR attention** shows unpublished PRs, PRs closed without merging, and unavailable or stale statuses. The selected review shows its own status beside the PR link. Start the server with an authenticated `gh` profile to refresh GitHub status.

To hear when an agent requests a decision, open **Settings** and select **Play a sound for new escalations**. Choose **Test sound** to hear the chime. Keep the tab open. When you reopen it, click the page once to allow playback. Your browser remembers the setting at the same address and port.

In **Settings → Private practices**, choose **Add private practice** to write a rule for future objectives in this clone. Use **Edit** or **Delete** next to an existing rule. Rules you adopt in the **Inbox** with **Adopt for me in this clone** also appear here. [Manage private practices from the CLI](cli.md#manage-private-practices)

Each group shows the newest objectives first. **Merged** uses GitHub merge time when available. Other groups use acceptance, review or creation order. The server checks PRs in the background using `gh`.

Before launch, use **Add prerequisite** to combine conditions. Review availability, acceptance, GitHub merge and commit ancestry are separate conditions. Once all are met, **Launch agent** becomes available. **Wait for my input** blocks progress until you answer. Running agents see the hold at the next Kiros gate check.

**Ask Question** opens a side conversation from the objective or a pending decision. Each question forks the owner’s Claude or Codex session with up to ten recent chat messages. The decision stays pending. Closing the dialog clears the chat. Older Claude sessions lack a recorded ID. Codex registers on its first Kiros call from the owner terminal. The inbox groups ordinary notices under **Notifications** and excludes them from its badge.

**Workers** lists the owner, registered workers and their live Herdr child terminals. Choose **View terminal** to interact directly with the existing Herdr terminal. Finished sessions show their final output. Closing the dialog detaches the browser and leaves the process running. Choose **Open in Herdr** to interact with the same terminal. A worker registered with the `web` provider has an **Open session** link.

Status icons use the same cues in the queue and objective view. Amber marks decisions and blocks, blue marks active work, violet marks reviews, green marks completion or passing checks, and red marks failures.

Browse the queue with `j` and `k`. Press `gg` to jump to the first objective or `G` for the last. Press Enter to open the focused objective. On its detail page, use `j` and `k` to move between controls. Press `g` then `i` to visit the inbox, or `g` then `q` to return to the queue. Press `Ctrl+H` anywhere in the client to focus the sidebar. If a form is open, this closes it without submitting your draft. Press `?` for the shortcut list.

Press **⌘K** on macOS or **Ctrl+K** to search objectives. Use the arrow keys and Enter to open a result or choose a dropdown option. In **Recently opened**, revisiting an objective keeps its link in place. In **Current activity**, a blue spinner appears while Kiros selects a playbook and while an objective runs. The same indicator appears on the objective and respects your device’s reduced-motion preference.

## Get your first result

> Use Kiros to find how this project runs its tests. Give me a report with the command and where it is defined.

The agent works in a separate checkout and saves its findings. From the project root, run `kiros list`. Copy the objective ID from the first column and run `kiros review ID`, replacing `ID` with that value. You'll see the report, the commit it describes and the checks Kiros ran.

To try the same path entirely in a terminal, follow the [worked example](examples.md). To change how the next objective runs, see [How it works](how-it-works.md).

[Launch Claude or Codex, follow workers and answer the inbox](coordination.md).
