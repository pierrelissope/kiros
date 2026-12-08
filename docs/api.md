# Local API

From your Git project, send one request to `kiros api`. It returns JSON.

```sh
echo '{"method":"objective.add","params":{"intent":"Explain how tests run","deliverables":["report"]}}' | kiros api
echo '{"method":"objective.list"}' | kiros api
```

For a frontend, run `kiros serve`. Have your backend send the same JSON via `POST /api` over the Unix socket it prints. Socket clients have full access. Checks execute project code with your filesystem and network permissions.

| Method | Parameters (optional in brackets) | What it does |
| --- | --- | --- |
| `project.inspect` | — | Read current or suggested practices and the storage mode (`git` or `local`) |
| `project.configure` | practices, [previous], [storage] | Select `git` or `local`. Omitting `storage` preserves the current mode. Save practices and initialize a missing memory index. Returns its path in `memory`. Pass the previous practices when updating. |
| `objective.add` | intent, [deliverables], [id], [source], [waitsFor] | Queue work. Reuse an ID for retries. |
| `objective.list` | — | Read the queue |
| `objective.get` | id | Read status, notes, result versions and `memory` (index path relative to the checkout, or null if absent from the starting commit or local snapshot) |
| `objective.start` | id | Get a separate checkout and its practices |
| `objective.finish` | id, body, [deliverables], [checks] | Check the committed work and save the Markdown review or report |
| `objective.complete` | id, review | Accept the latest verified review and return the objective with status and phase `done` |
| `result.get` | id, [number] | Read a saved result, check output and patch |
| `result.publish` | id | Open or update the draft PR for the verified commit |
| `objective.note` | id, text, [kind], [notify], [priority], [key], [category], [cause], [practice] | Record feedback. Use `friction` for problems worth tracking. |
| `improvement.list` | — | Group friction by description. Link follow-up work with `source`. |

At creation, `deliverables` lists required kinds, such as `["pr","report"]`. Omit it to leave the choice open. During framing, use `requestedDeliverables` in `objective.plan` to record kinds explicitly named in the prose. The plan can propose and revise the list while retaining required kinds. At finish, `body` is the shared review. Each deliverable may be a kind or an object with `kind` and optional `title` and Markdown `body`. Content is saved with that result version. If you omit the list, the review supplies the content for the planned kinds. Publishing the PR takes a separate `result.publish` call.

Delivery is `patch`, `report`, `artifact` or `pr`. Publishing requires passing checks, a GitHub origin, push access and an authenticated `gh`. After changing a commit, finish again before publishing. To export patch bytes directly, run `kiros patch ID > change.patch`.

## Results and retries

`objective.add` accepts a caller-supplied ID. Retrying the same request returns the existing objective. `objective.start` returns the workspace and captured practices. Call `objective.finish` with the review text after committing the changes in that workspace.

`result.get` returns the review, baseline and candidate hashes, check outcomes and output, plus the patch and its `patchEncoding` (`utf8` or `base64`). Its `stale` field is true when the objective checkout moved and null when its current head is unavailable. Pass a result number to read an older version.

[Run a client against the socket](build.md) · [Follow an objective](how-it-works.md)

## Accept a review

Read `kiros review ID REVIEW`. To accept that version, run `kiros complete ID REVIEW` or call `objective.complete` with the same objective ID and numeric review number. Kiros requires the latest passing review, its verified checkout commit and resolved decisions. A retry with the same review returns the completed objective.

Acceptance records the review number in the objective notes. An accepted review still satisfies a `ready` dependency. An `integrated` dependency also checks that the verified commit belongs to the starting history. To resume work, request a follow-up on the accepted review.

## Track a review follow-up

Send `{"method":"objective.followUp","params":{"id":"exports","review":12,"text":"Show the result with an empty CSV."}}`. Replace `12` with the latest saved review’s `number`. Each review accepts one follow-up request. Repeating the same text reuses the recorded request.

Read the `followUp` object returned by `objective.get` to track progress.

- `dispatch` reports delivery to the runtime. After `sent`, playbook selection may still be pending.
- `previousPlaybook` records the earlier choice. The owner submits `playbook` and `followUpOf: 12` via `objective.plan`. The chosen name appears in `followUp.playbook`, even when the router selects the same playbook again.
- `answer` holds the number of the first review delivered in response. Pass this number to `result.get` to read it. Its `followUpOf` points back to review 12.

## Coordination

| Method | Parameters | Result |
| --- | --- | --- |
| `objective.run` | id, [runtime] | Launch or find the owner terminal. Runtime is codex or claude. |
| `objective.handoff` | id, from, runtime, checkpoint | Use the current owner token as from. Save the checkpoint and switch sessions. |
| `objective.followUp` | id, review, text | Reopen the latest saved review, dispatch the request to the router and return its dispatch status. |
| `objective.plan` | id, [followUpOf], [playbook], [title], [requestedDeliverables], [deliverables], [steps], [revision] | Send the short objective title with the first steps. Omitting it on revisions keeps the current title. |
| `step.start` | id, step | Start a ready step. Multiple independent steps can run. |
| `step.done` | id, step, evidence | Complete a running step with evidence. |
| `objective.dependencies` | id, waitsFor | Replace prerequisites before admission. |
| `objective.gate` | id, [step] | Read open, reasons, waitsFor and proofs. |
| `objective.signal` | id, name, evidence | Record an immutable named milestone. |
| `objective.context` | id, text, [notify], [priority], [key] | Add context for all workers. |
| `worker.attach` | id, name, provider, address | Register a terminal, URL or provider-specific reference. |
| `worker.detach` | id, name | Remove the worker link. |
| `decision.ask` | id, text, [key], [category], [priority], [evidence], [recommendation], [blocks], [owner], [options], [expiresAt], [cause], [practice] | Open a decision or record a permitted routine recommendation. Noncritical questions require evidence. |
| `improvement.propose` | id, text, [key], [evidence] | Submit a practice to the inbox. |
| `inbox.list` | [scope] | Return pending items and unavailable repositories. Use all to span local repositories. |
| `decision.renew` | ref, revision, [expiresAt] | Reopen a rejected or expired decision on human instruction. |
| `improvement.metrics` | — | Proposals, affected objective IDs and before/after recurrence by cause and playbook. |
| `inbox.resolve` | ref, answer, [outcome], [revision], [commit] | Save the human reply. For a human decision, `notification.state` reports `sent`, `no_owner`, `unavailable` (retry the same reply), or `unconfirmed` (inspect the terminal). |

In `waitsFor`, use an ID for a verified result, or an object such as `{"id":"api","when":"integrated"}`. For a milestone use `"when":"signal:contract"`. Priorities are `routine`, `normal` and `critical`. Reuse the same `key` to retry an inbox submission. Socket clients are trusted and can read the local cross-repository inbox. [Coordinate an objective](coordination.md)

Each step has a stable ID, a title and optional prerequisites, e.g. `{"id":"tests","title":"Test permissions","after":["routes"]}`. Pass the current plan `revision` and the complete list when revising steps. `objective.get` returns `phase` and `plan` with each step’s state, decisions and evidence. In `decision.ask`, `blocks:["routes"]` holds that step and its dependents. Omit `blocks` to hold the whole objective. Answering clears only that decision.

An identical question reuses its reference. Supply a stable key to distinguish separate requests. Pass answer strings in `options`, the decision maker in `owner` (routing metadata for trusted local clients), and a timezone-qualified ISO timestamp in `expiresAt`. Reject with `outcome:"rejected"` and the reason in `answer`. Rejection and expiry keep the gate closed. After renewal the next reply must include the new revision.

`objective.list` and `objective.get` return the display title in `title` and the full request in `intent`. Until a title is published, the display title uses the first line of the request.
