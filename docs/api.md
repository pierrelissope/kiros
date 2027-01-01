# Local API

Send one JSON request to `kiros api` from the project repository. Read methods return data such as queue entries, steps or saved results. Write methods can create work or change project state. The first example queues an objective and the second reads the queue.

```sh
echo '{"method":"objective.add","params":{"intent":"Explain how tests run","deliverables":["report"]}}' | kiros api
echo '{"method":"objective.list"}' | kiros api
```

For a persistent client, run `kiros serve` and send the same JSON via `POST /api` over the printed Unix socket. Socket clients have full access. Checks execute project code with your filesystem and network permissions. See [Build on the API](build.md) for a read-only queue viewer.

| Method | Parameters (optional in brackets) | What it does |
| --- | --- | --- |
| `project.inspect` | — | Read current or suggested practices and the storage mode (`git` or `local`) |
| `project.configure` | practices, [previous], [storage] | Select `git` or `local`. Omitting `storage` preserves the current mode. Save practices and initialize a missing memory index. Returns its path in `memory`. Pass the previous practices when updating. |
| `project.riskPolicy` | — | Read the clone's merge policy |
| `project.setRiskPolicy` | previous, policy | Replace the policy if it matches `previous` |
| `project.privatePractice.list` | — | List private practices as `{id, text, revision}` objects |
| `project.privatePractice.add` | text | Add a private practice or return the existing practice with the same text |
| `project.privatePractice.update` | id, revision, text | Replace the text and return the updated practice |
| `project.privatePractice.delete` | id, revision | Delete a private practice and return `{deleted: true}` |
| `objective.add` | intent, [deliverables], [id], [source], [waitsFor], [fileIds] | Queue work. Reuse an ID for retries. |
| `objective.list` | [includeSteps] | Read the queue |
| `objective.get` | id | Read status, notes, result versions and `memory` (index path relative to the checkout, or null if absent from the starting commit or local snapshot) |
| `objective.start` | id | Get a separate checkout and its practices |
| `objective.requeue` | id, previous, reason, confirm | Requeue a stopped objective or an active one whose agent exited. |
| `objective.stop` | id | End work and return the stopped objective. Its plan, checkout, and saved reviews remain accessible. |
| `objective.delete` | id | Remove a queued, stopped, or done objective from Kiros. Return `{id, status: "deleted"}`. |
| `objective.finish` | id, body, [html], [deliverables], [checks], [mergeProof] | Check the committed work and save the Markdown review with optional HTML |
| `objective.complete` | id, review | Accept the latest verified review and return the objective with status and phase `done` |
| `result.get` | id, [number] | Read a saved result, check output and patch |
| `result.publish` | id | Open or update the draft PR for the verified commit |
| `result.merge` | id, number, method | Evaluate and record a merge attempt for a GitHub PR |
| `result.mergeHistory` | id | Read the objective’s merge attempts and their recorded outcomes |
| `result.recordMergeOutcome` | id, attempt, outcome, evidence | Record `reverted` or `reworked` for a successful automatic merge |
| `objective.note` | id, text, [kind], [notify], [priority], [key], [category], [cause], [practice] | Record feedback. Use `friction` for problems worth tracking. |
| `improvement.causes` | — | List recorded setup and workflow causes, including first occurrences. Each row has `cause`, `objective`, `playbook` (initial or null) and the proposed `practice`. Deleted objectives are excluded. |
| `improvement.list` | — | Group friction by description. Link follow-up work with `source`. |

At creation, `deliverables` lists required kinds, such as `["pr","report"]`. Omit it to leave the choice open. During framing, use `requestedDeliverables` in `objective.plan` to record kinds explicitly requested in the objective text. The plan can propose and revise the list while retaining required kinds. At finish, `body` is the shared review. Each deliverable may be a kind or an object with `kind` and optional `title` and Markdown `body`. Content is saved with that result version. If you omit the list, the review supplies the content for the planned kinds.

Pass an optional `html` string alongside the Markdown `body` in `objective.finish`. Supply the full document with inline CSS and evidence embedded as `data:` URLs. Kiros stores it with that review version and returns it as `html` in the core `result.get` response. Reviews saved without HTML keep their Markdown view.

For a PR planned through Kiros, keep the hidden `data-kiros-review-pr` paragraphs in the template included with `kiros skill kiros-feature-review`. The browser server fills both links using that version’s published PR URL.

The owner plans a PR by default for repository changes to integrate. Explicit alternate delivery instructions, such as import only, take precedence. A default PR appears in the plan's `deliverables`. The `requestedDeliverables` field records explicit requests.

Creating, launching, and finishing an objective keep the work local. The owner calls `result.publish` separately to open or update the draft PR from a saved review. Publishing requires a current review with a `pr` deliverable, a non-empty patch and passing checks. It also requires a GitHub origin, push access and an authenticated `gh`. After changing a commit, finish again before publishing. Merging follows the repository's merge policy.

Delivery is `patch`, `report`, `artifact` or `pr`. To export patch bytes directly, run `kiros patch ID > change.patch`.

## Private practices

Private practices are stored in the clone's Kiros database, including practices adopted through the Inbox. Kiros uses the current rules when it prepares an objective. Objectives with a saved snapshot keep the rules they already captured. `project.inspect` returns the current texts in `privateGuidance`.

Pass `id` and `revision` as JSON integers. Use the revision returned by the list, add, or update method. Update and delete fail if that revision has changed. Text must be nonempty after trimming. An update fails if another practice already has the same text.

## Results and retries

For a PR deliverable, `result.get` returns the decision for the saved base and head in `risk.disposition` (`human-review` or `auto-merge-eligible`). Read `risk.reasons` for the explanation and `risk.policy` for the current rules. An empty or unverifiable diff requires human review. GitHub checks run separately when the agent calls `result.merge`.

### Configure the merge policy

Read `project.riskPolicy`. Pass its response as `previous` and the complete replacement as `policy` to `project.setRiskPolicy`. Kiros rejects stale edits. A new clone uses these defaults.

| Field | Default | Effect |
| --- | --- | --- |
| `mode` | `"observe"` | Records the outcome. Only `"automatic"` permits a merge request. |
| `allowTestsAndRenames` | `false` | Set to `true` for PRs limited to [eligible tests and exact renames](merge.md). |
| `humanReviewPaths` | `[]` | Exact repository paths and directories ending in `/` always require human review. |

### Send a merge request

1. Save a passing HTML review with a `mergeProof` such as `{"scopePaths":["tests/cart.test.ts"],"outsideScope":[],"unverified":[]}`. Include both paths of a rename and list scope deviations or gaps in verification. Kiros compares the declared paths with the actual diff. Recognized changes to existing test files, including moves that affect test discovery, require human review.
2. Follow CI and call `result.merge` with the PR number and `merge`, `squash` or `rebase`. The PR must match the project repository, reviewed commit and target. Resolve any open decisions and satisfy the required reviews. The account performing the merge must be subject to the repository protections.
3. Kiros reclassifies the change against the current GitHub target. The target commit must be in the verified head’s history. GitHub must report the PR ready and its checks passing.

In observation mode Kiros records `would-merge`. Only `mode: "automatic"` sends a merge request. Other statuses include `human-review`, `blocked`, `merged`, `already-merged`, `merge-unconfirmed` and `interrupted`. `result.mergeHistory` returns the policy snapshot, PR number, verified head, decision and follow-up outcomes.

Kiros requests an immediate merge and rereads the target before the request. The GitHub endpoint atomically guards the head SHA. Require an up-to-date branch in GitHub to protect against concurrent updates to the target. GitHub merge queues and ambiguous states need manual handling.

For a new PR, Kiros uses the first usable title from the PR deliverables, the saved objective plan title, or the verified commit subject, in that order. Use a descriptive title on one line, up to 72 characters, and follow the repository’s title conventions. Kiros excludes the objective prompt and its first line. If every title is unusable, publication fails before pushing. Save a new review with a valid PR deliverable title and retry. An existing PR keeps its title when Kiros updates the commit and description.

`objective.add` accepts a caller-supplied ID. Retrying the same request returns the existing objective. `objective.start` returns the workspace and captured practices. Call `objective.finish` with the review text after committing the changes in that workspace.

`result.get` returns the review, baseline and candidate hashes, check outcomes and output, plus the patch and its `patchEncoding` (`utf8` or `base64`). Its `stale` field is true when the objective checkout moved and null when its current head is unavailable. Pass a result number to read an older version.

[Run a client against the socket](build.md) · [Follow an objective](how-it-works.md)

## Read the queue and its steps

`objective.list` returns an array in creation order. Each row has `id`, `title`, `intent`, `source`, `requestedDeliverables`, `deliverables`, `delivery`, `status`, `phase`, `blockedBy` and `progress`. With a plan, `progress` is `{done, total}`, counting steps. Before planning it is `null`.

Send the JSON boolean `true` to include two additional fields. Omitting `includeSteps` or passing `false` omits both fields.

```json
{"method":"objective.list","params":{"includeSteps":true}}
```

| Field | Values |
| --- | --- |
| `steps` | Array of `{title, state}` in plan order, or `[]` without steps. States are `ready`, `running`, `waiting` for a prerequisite, `blocked` by a decision, and `done`. Use `objective.get` for step IDs, prerequisites and evidence. |
| `ownerRuntime` | `"codex"`, `"claude"` or `null` when no owner is recorded. |

An objective's `status` is `queued`, `active`, `ready`, `needs_attention`, `stopped`, or `done`. A successful delivery sets `ready` (**In review** in the web client). `phase` gives the current stage. It can also be `waiting` for a gate, `routing` for follow-up selection, or `framing` or `executing` for active work.

### Pull request status

`objective.list` and `objective.get` include `pullRequest` beside the objective lifecycle fields. The value comes from the newest review with a PR deliverable or publication. A newer PR review without a URL takes precedence over an older publication. A report-only review leaves the most recent PR visible. Each review in `objective.get.results` and in `result.get` has its own `pullRequest` value.

| Value | Meaning |
| --- | --- |
| `null` | No PR for this objective or review. |
| `{state: "unpublished", review}` | A PR deliverable has no published URL. `review` is the result number or `null` before the first PR review. |
| `{state, review, url, reason, checkedAt, stale}` | A published PR. `state` is `open`, `merged`, `closed` (without merging), or `unknown`. `review` is the result number. |

`reason` on an open PR is `draft`, `ci`, `review`, `conflicts`, `behind`, `blocked`, or `null`. The CI reason reflects pending or failing GitHub checks, including optional checks. `checkedAt` is the timestamp of the last successful GitHub check in ISO 8601 format, or `null` before the first observation. An observation other than a confirmed merge becomes `stale` after five minutes without a successful check.

`kiros web` and `kiros serve` refresh PRs in the background using the active `gh` profile. They retry at most once per minute per GitHub URL. The API returns the locally saved observation immediately. `kiros api` reads that same observation, including when GitHub is unavailable.

## Stop or delete an objective

Send `{"method":"objective.stop","params":{"id":"exports"}}` to end queued work, active work, or work awaiting review. Kiros ends its own Herdr owner sessions. Independently attached workers keep running. A stopped objective stays readable. To resume it, the operator must first return it to the queue. New publication requests fail. A Git push or PR publication already in progress can finish.

To correct an accidental stop, send `{"method":"objective.requeue","params":{"id":"exports","previous":"stopped","reason":"Stopped the wrong objective","confirm":true}}`. Use `"previous":"active"` if the agent exited while the objective was active. Kiros checks the current status and requires a nonempty reason. It rejects a launch in progress, a pending independent review, a live agent, or an uncertain session. For example, Kiros cannot verify a checkout started manually without a tracked owner. Herdr must confirm that the owner, attached workers, and their child terminals have finished.

Kiros records the reason and previous status in the objective history. It keeps the checkout, plan, decisions, dependencies, and reviews. Requeueing cancels any pending launch. To start work again, use `objective.run` or `objective.start`. The usual checks still apply.

Send `{"method":"objective.delete","params":{"id":"exports"}}` to remove the objective from the queue and make its detail and reviews inaccessible. Stop active work and work awaiting review first. Kiros refuses deletion while another visible objective references the ID as a source or prerequisite. Kiros marks the stored record as deleted and reserves its ID. The Git checkout and its contents stay on disk. Retrying a successful deletion returns the same receipt.

## Accept a review

Read the saved review with `result.get`, using its `number`. When the operator accepts that version, send the same number as `review`. For example, if you just read review 12 of `exports`, send this request.

```json
{"method":"objective.complete","params":{"id":"exports","review":12}}
```

The CLI equivalent is `kiros complete exports 12`. The number must be a positive JSON integer for the latest saved review of that objective. The first acceptance requires status `ready`, the verified commit at the checkout's HEAD, a completed plan if one exists, and resolved decisions. If another review supersedes it, read that version and ask the operator to accept it explicitly.

Success returns the objective with `status` and `phase` set to `done`. Retrying the same acceptance while the objective is done returns the same state and records a single completion note. The saved review and patch remain readable. Acceptance is independent of PR publication and merge. A `ready` dependency still checks the verified checkout. An `integrated` dependency also checks its Git ancestry.

## Track a review follow-up

Send `{"method":"objective.followUp","params":{"id":"exports","review":12,"text":"Show the result with an empty CSV."}}`. Replace `12` with the latest saved review’s `number`. Each review accepts one follow-up request. Repeating the same text reuses the recorded request.

Read the `followUp` object returned by `objective.get` to track progress.

- A new follow-up changes `status` to `active`. The objective enters `routing` while it awaits a playbook and its gate is open. The old acceptance cannot close the reopened work.
- `dispatch` reports delivery to the owner. For `pending`, retry the same request and text once the owner is available. For `unconfirmed`, inspect the terminal before taking further action. For `sent`, read the objective to follow progress. A different request on a review that already has a follow-up is rejected.
- `previousPlaybook` records the earlier choice. The owner submits `playbook` and `followUpOf: 12` via `objective.plan`. The chosen name appears in `followUp.playbook`, even when the router selects the same playbook again.
- `answer` holds the number of the first review delivered in response. Pass this number to `result.get` to read it. Its `followUpOf` points back to review 12.

## Browser HTTP API

`kiros web` serves the factory on the loopback address it prints. Its `POST /p/<id>/api` handler accepts the methods and parameter keys below. For the full core API, use `kiros api` or the Unix socket from `kiros serve`.

Use `GET /projects` to list the names and IDs registered on this port. Keep the `/p/<id>/` prefix for project requests, including attachments and terminal connections.

| Method | Parameters (optional in brackets) |
| --- | --- |
| `request.submit` | id, text, [attachments], [requirements], [decisions], [fileIds] |
| `request.list` | — |
| `request.get` | id |
| `request.launch` | id, [runtime], [authorizeWork] |
| `initiative.propose` | id, request, [requestRevision], revision, graph |
| `initiative.begin` | id, revision, [evidence], [runtime], [authorizeMembers], [authorizeReviews], [authorizeQa], [qaCommands] |
| `initiative.list` | — |
| `initiative.get` | id |
| `initiative.events` | id, [after] |
| `initiative.qa` | id, revision |
| `initiative.correct` | id, member, attempt, correction, [launch], [fileIds] |
| `dispatch.status` | — |
| `dispatch.configure` | total, review, previous |
| `review.configure` | initiatives, allPullRequests, previous |
| `review.launch` | id, result, [runtime], [authorizeCorrection] |
| `review.status` | id, result |
| `review.list` | id |
| `review.respond` | id, result, response |
| `review.arbitrate` | id, result, arbitration, [fileIds] |
| `review.correct` | id, result, correction, [fileIds] |
| `review.resume` | id |
| `feedback.list` | id |
| `feedback.save` | id, result, revision, answered, changes, later, [fileIds] |
| `feedback.submit` | id, result, revision |
| `web.overview` | None |
| `web.projectRules` | None |
| `project.setRiskPolicy` | `previous`, `policy` |
| `web.saveProjectInstructions` | `instructions`, `previous` |
| `web.readProjectGuide` | `path` |
| `web.saveProjectGuide` | `path`, `body`, `revision` |
| `web.workers` | `id` |
| `web.workerScreen` | `id`, `session` |
| `web.openWorker` | `id`, `session` |
| `objective.get` | `id` |
| `objective.add` | `intent`, [`id`], [`deliverables`], [`waitsFor`], [fileIds] |
| `objective.dependencies` | `id`, `waitsFor`, [`previous`] |
| `web.waitForInput` | `id`, `key`, `text` |
| `web.clarify` | `id`, `owner`, `question`, `history`, [`ref`, `revision`] |
| `objective.run` | `id`, [`runtime`] |
| `objective.stop` | `id` |
| `objective.requeue` | `id`, `previous`, `reason`, `confirm` |
| `objective.delete` | `id` |
| `objective.context` | `id`, `text`, [fileIds] |
| `objective.complete` | `id`, `review` |
| `objective.followUp` | `id`, `review`, `text`, [fileIds] |
| `result.get` | `id`, [`number`] |
| `inbox.resolve` | `ref`, `answer`, [`custom`], [`revision`], [`outcome`], [`commit`], [fileIds] |
| `decision.renew` | `ref`, `revision`, [`expiresAt`] |

`web.overview` returns the project name and four arrays. `objectives` includes steps and prerequisite edges with their matching proofs. `items` contains unanswered inbox entries. `requests` links the original text to admitted work. `plans` supplies proposed and active assignments, superseded IDs and current target verification (`verified`, `failed` or `null`). The browser joins these by ID. Load a full request with `request.get` and a plan with `initiative.get`.

`web.waitForInput` opens a blocking decision. `web.clarify` returns `{answer}` from a temporary fork of the owner session. Pass `owner.token` as `owner` and an empty array followed by up to ten alternating messages as `history`. Include the reference and revision for a pending decision. Reopen the chat if the owner or decision changes. Prerequisite changes reject mismatched `previous` lists. Use `done` for human acceptance and `merged` for the latest verified review’s GitHub merge.

Browser `result.get` adds `reviewHtml` and `deliverables[].bodyHtml` for rendered Markdown. For a saved HTML document, it returns `htmlPath` in place of the raw `html` string. `GET /p/<id>/review?objective=ID&number=REVIEW` serves the document for that version. Add `&download=1` to request it as an HTML attachment. The browser server sandboxes the document and blocks scripts and network resource loads.

`web.projectRules` returns `instructions`, `storage`, `guides` and `privateGuidance` for the settings screen. `web.saveProjectInstructions` saves the instructions through `project.configure` and fails when `previous` no longer matches the stored text. `web.readProjectGuide` and `web.saveProjectGuide` read and write one Markdown guide under `.kiros/`, and `revision` rejects a save over a newer edit. Each save returns `{saved: true}`.

The three session methods are browser-server operations. `web.workers` returns `{sessions, available}`. Each session has a `key`, `name`, `role`, `provider`, `address`, `status` and `terminal` flag. For a session with `terminal: true`, pass its `key` as `session`. `web.workerScreen` returns `{text, status}` for a read-only preview. `web.openWorker` focuses the existing terminal in Herdr and returns `{opened: true}`. Each request resolves the session against the objective again.

Send one JSON object with `method` and an optional `params` object. The request body limit is 1 MiB. The server requires its own host and origin and accepts `Sec-Fetch-Site` only when absent or `same-origin`. It returns 403 for a host or origin mismatch, 405 for a different HTTP method on `/p/<id>/api`, and 415 for a content type other than `application/json`. Unsupported API methods, extra parameter keys and application errors return 400 with a JSON `error` string. [Call the browser API](build.md#read-the-built-in-web-client)

## Coordination

| Method | Parameters | Result |
| --- | --- | --- |
| `codexModel.get` | [id] | Return the model for the next Codex launch and its source (`objective`, `user` or `default`). |
| `codexModel.set` | model, [id] | Set a model name or pass JSON `null` to reset. Include an objective ID for an override, omit it for the user preference across repositories. Returns the same result as `codexModel.get`. See [model precedence](cli.md#choose-the-codex-model). |
| `objective.run` | id, [runtime] | Launch or find the owner terminal. Runtime is codex or claude. |
| `objective.handoff` | id, from, runtime, checkpoint | Use the current owner token as from. Save the checkpoint and switch sessions. |
| `objective.followUp` | id, review, text, [fileIds] | Reopen the latest saved review, dispatch the request to the router and return its dispatch status. |
| `objective.plan` | id, [followUpOf], [playbook], [title], [requestedDeliverables], [deliverables], [steps], [revision] | Send the short objective title with the first steps. Omitting it on revisions keeps the current title. |
| `step.start` | id, step | Start a ready step. Multiple independent steps can run. |
| `step.done` | id, step, evidence | Complete a running step with evidence. |
| `objective.dependencies` | id, waitsFor, [previous] | Replace prerequisites before admission. |
| `objective.gate` | id, [step] | Read open, reasons, waitsFor and proofs. |
| `objective.signal` | id, name, evidence | Record an immutable named milestone. |
| `objective.context` | id, text, [notify], [priority], [key], [fileIds] | Add context for all workers. |
| `worker.attach` | id, name, provider, address | Register a terminal, URL or provider-specific reference. |
| `worker.detach` | id, name | Remove the worker link. |
| `decision.ask` | id, text, [key], [category], [priority], [evidence], [recommendation], [blocks], [owner], [options], [expiresAt], [cause], [practice] | Open a decision or record a permitted routine recommendation. Noncritical questions require evidence. |
| `improvement.propose` | id, text, [key], [evidence] | Submit a practice to the inbox. |
| `inbox.list` | [scope] | Return pending items and unavailable repositories. Use all to span local repositories. |
| `decision.renew` | ref, revision, [expiresAt] | Reopen a rejected or expired decision on human instruction. |
| `improvement.metrics` | — | Proposals, affected objective IDs and before/after recurrence by cause and playbook. |
| `inbox.resolve` | ref, answer, [custom], [outcome], [revision], [commit], [fileIds] | Save the human reply. For a human decision, `notification.state` reports `sent`, `no_owner`, `unavailable` (retry the same reply), or `unconfirmed` (inspect the terminal). |

To answer a decision in your own words, send `inbox.resolve` with `custom: true`, your text in `answer` and the current revision. If you omit `custom` and the decision lists options, choose one of them. To keep the work blocked, send `outcome: "rejected"` with the reason in `answer`. `objective.context` adds a note and leaves the decision open.

In `waitsFor`, use an ID for a verified result, or an object such as `{"id":"api","when":"integrated"}`. For a milestone use `"when":"signal:contract"`. Priorities are `routine`, `normal` and `critical`. Reuse the same `key` to retry an inbox submission. Socket clients are trusted and can read the local cross-repository inbox. [Coordinate an objective](coordination.md)

Each step has a stable ID, a title and optional prerequisites, e.g. `{"id":"tests","title":"Test permissions","after":["routes"]}`. Pass the current plan `revision` and the complete list when revising steps. `objective.get` returns `phase` and `plan` with each step’s state, decisions and evidence. In `decision.ask`, `blocks:["routes"]` holds that step and its dependents. Omit `blocks` to hold the whole objective. Answering clears only that decision.

An identical question reuses its reference. Supply a stable key to distinguish separate requests. Pass answer strings in `options`, the decision maker in `owner` (routing metadata for trusted local clients), and a timezone-qualified ISO timestamp in `expiresAt`. Reject with `outcome:"rejected"` and the reason in `answer`. Rejection and expiry keep the gate closed. After renewal the next reply must include the new revision.

`objective.list` and `objective.get` return the display title in `title` and the full request in `intent`. Until a title is published, the display title uses the first line of the request.

## Orchestration

`fileIds` accepts IDs of files already uploaded in this project’s Web client. `request.submit` still accepts the legacy `attachments` list of text references and the `requirements` and `decisions` lists. A triage route can supply extracted `route.requirements` and `route.decisions` arrays. A marker of the form `[attachment:<id>]` preserves a file’s position in the text. Local manifests mark unavailable files.

| Method | Parameters | Result |
| --- | --- | --- |
| `request.submit` | id, text, [attachments], [requirements], [decisions], [fileIds] | Save immutable text and optional lists of references, requirements and prior decisions. |
| `request.list` | — | List requests and triage sessions. |
| `request.get` | id | Read the request and its current route revision. |
| `request.launch` | id, [runtime], [authorizeWork] | Start triage. Optionally authorize one owner for a simple outcome. |
| `request.completeTriage` | id, revision, route, [graph] | Assigned terminal only. Save evidence and disposition, admit work or propose a graph. |
| `request.route` | id, revision, route | Record a disposition without starting work. |
| `request.admit` | id, revision | Queue the single objective for an actionable route. |
| `initiative.propose` | id, request, [requestRevision], revision, graph | Save a proposal. Include the intake revision on creation and start graph revisions at zero. |
| `initiative.approve` | id, revision, evidence | Approve an exact graph and queue affected assignments. |
| `initiative.begin` | id, revision, [evidence], [runtime], [authorizeMembers], [authorizeReviews], [authorizeQa], [qaCommands] | Approve with evidence or resume a coordinator. Grant roles separately. QA requires the exact command list. |
| `initiative.list` | — | List initiatives and revisions. |
| `initiative.get` | id | Read members, coordinator, grants, QA plan and attempts. |
| `initiative.events` | id, [after] | Read up to 100 events after a numeric cursor. |
| `initiative.advance` | id, revision, [cursor] | Assigned coordinator only. Reconcile eligible work and save progress. |
| `initiative.qaAuthorize` | id, revision, commands | Authorize the exact target checks displayed in qaPlan.commands. |
| `initiative.qa` | id, revision | Verify the integrated target commit against approved checks. |
| `initiative.qaStatus` | id | Read verification attempts and current closure state. |
| `initiative.correct` | id, member, attempt, correction, [launch], [fileIds] | Request a targeted correction after a failed attempt. |
| `dispatch.status` | — | Read capacity, queue and reasons for holds. |
| `dispatch.configure` | total, review, previous | Set capacity and review reserve against previous values. |
| `dispatch.enqueue` | id, [runtime], [mode] | Queue manual or unattended work. Unattended launches require verified spending protection. |
| `dispatch.run` | [id] | Run an eligible manual ticket. |
| `dispatch.reconcile` | — | Resume eligible authorized launches within capacity. |
| `review.policy` | — | Read independent review settings. |
| `review.configure` | initiatives, allPullRequests, previous | Set two booleans to require independent review for initiative members or for all PRs. |
| `review.assign` | id, result, reviewer, [previous], [evidence] | Assign an existing independent Herdr terminal. |
| `review.launch` | id, result, [runtime], [authorizeCorrection] | Launch a dedicated reviewer for the saved result. |
| `review.checkout` | id, result | Open the exact reviewed commit from the assigned terminal. |
| `review.status` | id, result | Check the current review requirement and session. |
| `review.submit` | id, result, digest, verdict, evidence, [findings] | Submit pass or changes from the assigned terminal. Findings include severity, text and evidence. |
| `review.list` | id | Read review rounds, findings and responses. |
| `review.respond` | id, result, response | Record the owner response. |
| `review.arbitrate` | id, result, arbitration, [fileIds] | Record the operator decision on disputed feedback. |
| `review.correct` | id, result, correction, [fileIds] | Save the correction scope. |
| `review.resume` | id | Dispatch a pending correction. |
| `feedback.get` | id, result | Read private feedback on one revision. |
| `feedback.list` | id | Read private feedback history. |
| `feedback.save` | id, result, revision, answered, changes, later, [fileIds] | Save an editable draft. |
| `feedback.submit` | id, result, revision | Submit a saved draft once. Only requested changes go to the owner. |

Each route requires `kind`, `rationale`, and an `evidence` array. Use `available` with `demonstration`, `existing` with `objective`, `reproduced` with `scenario` and `regressionCheck`, or `unreproduced` with `report`. Use `decision` with `question` and `options`, `prototype` with `question`, `objective` with `acceptance`, or `initiative` with `proposal`.

A graph has `title`, `coordinator`, `target`, and `members`. Each member has `key`, `intent`, `acceptance`, and optional `waitsFor`. Use member keys in dependency entries. Choose `done` if downstream work needs explicit acceptance. Choose `integrated` if it needs the verified commit in its starting history.
Each member can include a target `check`. Supply combined `scenarios` with `criterion`, `expected`, `command` and an optional `member`. Cover each original explicit requirement. Inspect the exact project and scenario commands in `qaPlan` before authorization. A changed graph or command list needs fresh authorization. See the [orchestration guide](orchestration.md).
