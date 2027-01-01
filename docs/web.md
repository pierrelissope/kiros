# Kiros Web

## Open a project

1. Run `kiros web` in your Git repository. If you build Kiros from source, run `bun run build` in the Kiros checkout, then use the full path to `dist/kiros` in place of `kiros`.
2. Open the link printed by the CLI. It ends in `/p/<id>/` and opens the legacy interface. If your old bookmark points to the server root, replace it with this project link.
3. To use the React workspace, append `react` to the link so it ends in `/p/<id>/react`. Both interfaces use the same local objectives, decisions and reviews. You don’t need to migrate data.

To return to the legacy interface, press **Cmd+K** or **Ctrl+K** and choose **Open legacy interface**. If the workspace fails to load, open the original project link directly.

## Open several repositories

Run `kiros web` in each repository. The first terminal hosts the server. Later commands print the project link and exit. Visit `http://kiros.localhost:4242/` to see the projects. If your browser cannot resolve that name, replace only `kiros.localhost` with `127.0.0.1` in the printed link.

In the React workspace, use **Switch project** in the sidebar or press **Cmd+K** or **Ctrl+K** and choose **Switch to** followed by the project name. Switching affects only the current tab.

Each link includes `/p/<id>/`. Repositories with the same name have different IDs. Linked Git worktrees also get separate links. Each link edits guides in its own checkout. Worktrees still share the repository’s objectives and reviews. The server remembers repository paths on your machine. Objectives, attachments and reviews stay in each repository. If a link stops working after a move, run `kiros web` in the repository and use the new link.

If another program uses the port, run `kiros web --port 8080` in each repository. Use `--port 0` to start a server on an available port. Restart on the same port to reuse your links.

## Add Kiros to the Dock

1. Run `kiros web` and keep the first terminal open. The app needs the local server each time you use it.
2. On macOS Sonoma 14 or later, open the project link in Safari. Choose **File → Add to Dock**, then **Add**.
3. Open Kiros from the Dock. Choose a project if the app opens with an empty history. Safari and the installed app can have separate storage.

Use the same host and port for all projects. The app opens in its own window and remembers the last active project and interface on that origin. If a project is unavailable, choose another project or run `kiros web` in the missing repository.

The last active Kiros window keeps updating the app icon with the number of unanswered decisions in **Inbox**. Switching projects clears the previous count. Badge support depends on the browser, operating system and notification settings. Check **Inbox** if the icon shows no count. Kiros cannot update the badge while closed.

## Find an objective

Kiros opens on **Objectives**. Search by original wording, title or ID. Combine search with the agent and status filters. **Needs you** includes decisions, plan approvals and failed checks. **Waiting** shows what blocks each matching child. An objective with one active part and one waiting part appears once in each view.

## Follow an objective

Choose **New objective**, describe the outcome and attach any context. **Create objective** opens a page that keeps your original request alongside the answer, work or proposed plan. Leave **Start work automatically after triage** checked to authorize work on a single objective. **Advanced options** lets you choose the triage runtime or queue an objective directly.

**Objectives** shows one row per ask. If Kiros splits the work, use the arrow beside the title to see the sub-objectives and what each one needs. Use the right and left arrow keys to expand or collapse a focused row. Filtering by a child’s title opens its parent. The link at the top of a child’s page takes you back to the parent.

Open the parent to check dependencies, acceptance criteria and test commands before approving each revision. Use **Plan controls** to restart coordination or change launch and verification permissions. Finishing the parts still leaves a final check on the target branch.

## Decisions and updates

**Inbox** counts blocking decisions. Open a decision to see what it blocks and choose an answer. Open **Updates** for notifications or **Practice suggestions** to review proposed changes to project practices. On an objective, **Recorded decisions** and **Updates and suggestions** retain handled entries.

## Review a result

Open a result from **In review** to read that version. Use the review versions on the objective or in the reader to revisit earlier results. The address bar keeps the selected version across reloads. Check the result number under the objective title. The checks, pull request and independent review shown there belong to that result. Use **History** to read an earlier result.

Use **Mark as done** to accept the latest eligible result. If another result arrives during confirmation, read the new result and confirm again. Merging a pull request does not accept a result.

For a plan, check the parent row to see who acts next. Open the plan to see which prerequisites each objective needs. If final QA is running, wait for the outcome. You can inspect failed checks in **Target QA history**. Verification on a project branch and integration into local `main` are separate steps.

## Which action should I use?

| Goal | Action | Effect |
| --- | --- | --- |
| Understand a pending choice | **Ask Question** in Inbox or on the owner | A private read-only fork uses the owner’s runtime context. The decision stays pending. |
| Tell the owner something | **Add context** | Adds information to the objective. |
| Answer a decision | Resolve the item in **Inbox** | Records your answer for the affected work. |
| Request a correction | Submit feedback on the [review](artifacts.md) | Starts a follow-up against that version. |

## Terminals

On the objective, expand **Worker sessions** and select **View terminal** on an active Herdr session. Typing goes to the live worker. A finished session shows final output. A linked web worker opens through **Open session**. Use the private chat to ask without sending input to the live terminal.

## Settings

Open **Workspace tools**, then **Settings**. Check [capacity](coordinator.md), [independent review](reviews.md), [merge rules](merge.md) and [private instructions](memory.md) separately. Increasing capacity does not grant launch permission.

[Attach files](attachments.md) · [Decisions](decisions.md)
