# Coordinate an objective

> Fix empty exports and open a PR with a review artifact.

Write the request in your own words. The owner uses `poteto-mode` to select the playbook and records its name. If the skill is unavailable or you explicitly choose another workflow, the owner records the reason in the objective notes. A handoff resumes the recorded playbook. An investigation can deliver a report. Repository changes to integrate are delivered by PR unless you choose another delivery mode.

## Launch and hand off

`kiros add "…"` queues the request and prints an ID. Substitute it for `ID` below.

```sh
kiros run ID claude
kiros open ID
kiros context ID "Partner integrations also consume the CSV."
kiros handoff ID codex "Reproduced the empty export. The failing test is in export.test.ts."
```

Launching requires Herdr Core (`hc`) and a signed-in CLI for the selected runtime. Kiros opens one owner session in the objective checkout. Repeating the launch finds the live terminal. The owner decides when to delegate. Link any number of workers with `kiros attach ID NAME herdr TERMINAL` or `kiros attach ID NAME web URL`. Use `kiros open ID NAME` to connect.

On `run` and `handoff`, Kiros launches Codex with `--no-daemon --yolo` or Claude Code with `--dangerously-skip-permissions`. These modes disable the runtime’s command confirmations. Codex also disables its sandbox. The worktree isolates Git changes. Run the owner in an isolated environment to constrain its access.

The owner can record its plan directly. For actions still awaiting your authorization, the owner must call `decision.ask` before proceeding. That request appears in `kiros inbox`. Native prompts such as runtime sign-in stay in the terminal. Existing sessions keep their original launch mode.

Hand off from a separate controlling terminal after stopping concurrent edits by helpers and saving a checkpoint. Kiros ends the old owner session and starts the next one in the same checkout. Files, additional context, checkpoint and decisions carry over. Chat history stays with its runtime. To use an already open agent, `kiros start ID` prepares just the checkout.

## See where work stands

During framing, `kiros show ID` shows `framing` and the selected playbook as soon as the owner records it. The owner publishes a short title with the first steps. The queue shows that title alongside progress. Open the objective to read the full request. A back-office objective might look like this during execution.

```text
Playbook: feature · 1/4 steps
  [done] contract · Define routes · Schema reviewed
  [blocked] routes · Implement routes · decision …
  [running] types · Generate client types
  [blocked] tests · Test permissions · needs routes · decision …
```

The role question holds `routes` and its dependent `tests`. The worker generating types can continue. Answering the inbox releases that decision. Tests become available once the routes are done. `kiros list` summarizes progress across objectives. A running session can use `kiros wait ID routes` to wait for this specific step.

The owner can refine the plan as it learns. Completed steps retain their evidence through handoffs.

## Wait for a prerequisite

| What this objective needs | Append to `kiros add "…"` |
| --- | --- |
| A verified result from another objective | `--after PARENT_ID` |
| Human acceptance of the review | `--done PARENT_ID` |
| A GitHub merge of the latest review’s PR | `--merged PARENT_ID` |
| Its verified commit in the starting history | `--integrated PARENT_ID` |
| A specific fact, such as a validated contract | `--signal PARENT_ID contract` |

Combine conditions as needed. An agent or integration records a fact with `kiros signal PARENT_ID contract "Consumer validated the schema"`. The producer verifies the external condition. `kiros wait ID` waits for every condition. You can interrupt it and wait again later. Starting rechecks the conditions and records the evidence used for admission. Each objective keeps its own checkout.

## Decide from the inbox

`kiros inbox` shows pending items in registered repositories for your local account, even outside a repository. The agent first inspects the code and runs available tests. When it needs human judgment, it records the question, investigation and recommendation. In an active chat it relays the same reference. Answer in chat through the agent or with `kiros -C REPO_PATH answer REF "your answer"`. A valid answer releases the affected steps. To reject and keep them blocked, use `kiros reject REF "reason"`. To reconsider a rejected or expired question, use `kiros renew REF REVISION`, then `kiros answer REF "choice" NEW_REVISION`. Workers read new context and answers at checkpoints.

If the listed choices do not fit, use `kiros answer REF "Use JSON for new exports" --custom`. Kiros records your words as the decision. Read the answer with `kiros show ID`. To add background while leaving the decision open, use `kiros context ID "Older clients read CSV"`. The decision stays in the inbox.

When you answer, Kiros saves the decision and notifies the Codex or Claude session it launched for that objective. An owner that has ended its turn receives a prompt to read the outcome and resume eligible steps. A rejection keeps the affected work blocked. An independently opened session can use `kiros wait ID` and then `kiros show ID` to read the answer.

In `.kiros/factory.json`, `"autoDecide": ["format"]` allows a routine recommendation in the `format` category. Critical questions always require a person, including categories `authorization`, `destructive` and `security`. Notes appear in the inbox by default without blocking work. Additional context goes to the workers. Pass `--notify` to show it in the inbox as well.

## Verify and improve

For a feature, the `kiros-feature-review` skill prepares a review for someone new to the objective. A two-to-three-minute skim should cover the problem, observable change, evidence and decision. One worked example connects a user action to its visible result and the files that implement it. For each new command, the reader can find when to run it, what it changes and how to check the outcome. The review groups changed files by responsibility, explains customer impact and identifies any outstanding migration or communication. When a change crosses components or alters what two worktrees share, the skill calls for a small diagram of the affected path alongside the test that verifies the behavior. Link detailed evidence, the preview and the PR when available. A ChatGPT Site or Claude Artifact can present the same review when supported.

`kiros finish ID review.md --as report --check 'bun test export.test.ts'` adds a task-specific check to the project's required checks. Kiros runs the commands in a clean checkout of the commit and saves their outputs. The owner separately documents manual steps, observations, evidence and untested cases. Read the artifact with `kiros review ID`. An objective can request several deliverables. Repeat `--as` for additional kinds or attach Markdown with `--report FILE` and `--artifact FILE`.

The owner calls `result.publish` after a passing review with a PR deliverable and a non-empty patch, then shares the draft PR link. To publish a verified PR deliverable yourself, use `kiros publish ID`.

Propose a practice with `kiros propose ID "Check the empty CSV"`. Answer `private` for future objectives in this clone, `project` for a reviewable config change in the main checkout, or `decline`. In Git mode, commit the project practice to share it with other clones. In local mode, the next objective receives the updated file at start. SQLite keeps decisions and execution state local under the Git directory shared by worktrees. [API reference](api.md)

Use `kiros improvements` to see recurring causes, proposals and their observed pre- and post-fix rates. [Missing fixture example](examples.md)

## Follow up on a review

Run `kiros follow-up ID NUMBER "Show that B still works after removing A"` with the saved review number shown by `kiros review ID`. Kiros retains the request, review and checkout. For each new follow-up, Kiros invokes `$poteto-mode` in Codex or `/poteto-mode` in Claude Code with the request, review reference and previous playbook name. The router can choose the previous playbook again. The objective stays in `routing` until the owner records the selected playbook for this review with `objective.plan`. If the skill is unavailable, the follow-up remains blocked.

Repeating the same request for the same review reuses the dispatch. For `pending`, retry after restoring runtime access. For `unconfirmed`, inspect the terminal before using a handoff to recover. The next delivery names the review it answers. Use `kiros review ID NUMBER` to read the earlier version.
