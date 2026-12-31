# Kiros Web

## Home

**Home** shows decisions and verification failures that need attention, results ready for review, work in progress, and completed objectives. Each section shows up to three items. Open **Verification failures** to see all failed checks. Open **All objectives** for the full queue and its filters.

Use **New request** to describe the outcome and attach any context. Kiros starts triage when you submit. Keep **Start work automatically after triage** selected to authorize a single objective to start when it is eligible. Initiatives still require plan approval. Open **Advanced options** to choose a triage runtime or queue an objective directly.

## Requests and plans

Submitting a request opens that request in **Requests**. Return to it for an answer, a question, a linked objective, or a proposed plan. Use **Review plan** to read the objectives, dependencies, and acceptance criteria before approving a revision. Use **Back to request** to return to the original conversation.

**Home** links to plans that need approval. After approval, the plan shows progress and the obstacles to the next action. Use **Plan controls** to start a coordinator for an approved plan or manage its launch and QA grants.

## Decisions and updates

**Inbox** counts blocking decisions. Open a decision to see what it blocks and choose an answer. Open **Updates** for notifications or **Practice suggestions** to review proposed changes to project practices. On an objective, **Recorded decisions** and **Updates and suggestions** retain handled entries.

## Review a result

Open a result from **Ready for review** to read that version. Use the review versions on the objective or in the reader to revisit earlier results. The address bar keeps the selected version across reloads. When the latest passing review is ready, use **Mark as done** to mark the objective complete. The pull request status appears separately from the acceptance status.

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
