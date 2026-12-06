# Kiros v2 user journeys and acceptance scenarios

Kiros carries a change from a request to the delivery point its owner has authorized. A person working alone can keep the entire process on one machine. A team can divide intake, execution, review and delivery between its existing tools. In both cases someone arriving halfway through the work must be able to answer five questions. What was requested? What is running? What result exists? What can ship? Who needs to act?

The journeys below specify observable product behavior. Example names, timings, messages and revision labels are illustrative. A runtime may render the same facts in a terminal, an issue, a decision inbox or a service response. A client must identify examples, estimates and missing data separately from observed results.

## What the user can expect

| At this moment | User-visible result |
| --- | --- |
| Asking a question | An answer, with relevant sources. Asking what a change might cost leaves the queue untouched. |
| Exploring an idea | A working draft that can be revised or discarded. The agent identifies the decision that would change the work. |
| Asking for work | An objective with a stable reference, its intended outcome, scope, acceptance criteria and delivery target. Explicit work instructions or an authorized intake rule can submit it. |
| Running | The current action, its owner, dependencies and most recent progress. Closing the terminal preserves the objective. A client distinguishes a connected local foreground worker from a worker that can continue in the background. |
| Needing a decision | A concrete choice, a recommendation with reasoning, the actor authorized to decide and the consequence of each answer. |
| Delivering | The exact artifact, revision or release, the destination, the authority used and the recorded result from the destination. |
| Learning | A recorded friction, a proposed change with an owner and an evaluation that shows whether it helped subsequent work. |

### Four product decisions

| Decision | Approaches considered | Kiros v2 behavior and reason |
| --- | --- | --- |
| Onboarding | Complete policy questionnaire at install, or discover the repo and establish only the choices needed to start. | Discover first. Show the effective delivery boundary and storage scope before activation. Ask about missing capabilities when the affected action is requested. This keeps local adoption small and gives teams an inspectable policy. |
| Shaping | Give each idea a full specification, or submit from the conversation once the outcome is clear. | Scale the brief to uncertainty. A one-line fix can fit in one card. A multi-repo change can have children and dependency results. A research question can end with findings. An information request by itself spends no worker budget. |
| Autonomy | Pick one level for the whole factory, or grant specific actions in context. | Use named actions, target and task class. A team may allow edits and PR creation, delegate routine merges and reserve production promotion for a release owner. Each decision view shows the effective rule in plain English. |
| Improvement | Automatically promote every observation to shared instructions, or propose a change at the place that owns the failure. | Start with a scoped observation and an owner. Repeated setup failures can justify fixing a driver. A product invariant belongs in the code and tests. A behavioral experiment can justify a new playbook version. Sharing and promotion follow the destination's policy. |

## Install into an existing project

Mina opens the repo in her preferred agent and asks, “Set up Kiros here. I work locally and publish my own branches.” The install skill inspects the project and presents a proposed profile with concrete findings. An example preview follows.

```text
Project          report-viewer
Build and test   pnpm test from the project CI, run in packages/viewer
Run the app      pnpm dev from the project manifest
Data             one disposable test workspace required for the filter journey
Delivery         local patch on this machine
Decisions        Mina in this terminal
Learning         private friction history
Changes          repository profile, runtime adapter instructions, fixture recipe
```

Mina can inspect the diff, change delivery to a draft PR or enable the local profile. When she enables it, the installer validates the profile and displays passive readiness results. Mina can exercise a detected entry point in the authorized environment and retain its observed result. The preview and a passive check alone cannot certify that the app runs. For a service needing organization access the installer identifies the missing capability, its impact and the shortest owner action. Other usable capabilities remain available. Running installation again shows a diff against repository-owned settings and preserves manual edits.

For a team repository, Kiros can prepare the profile in a branch under the team's existing review rules. Org-wide constraints and repo choices are visible together, including which one determines a blocked action. A reviewer can approve a narrower repo profile. A new clone can reuse the versioned profile while obtaining local runtime identities and test data through the configured environment. When a project has several packages, intake binds the objective to the relevant package or asks which one is intended if discovery leaves a genuine ambiguity.

**J01 — Install, repeat, share.** Given a workspace with existing agent rules and two packages, installation previews its write set and identifies the relevant working directory. Activating twice creates one effective installation, preserves unrelated instructions and reports any conflict. A second clone can explain what it can do before starting work.

**J02 — Degraded readiness.** Given a local CLI that works and a UI fixture that is unavailable, the profile reports the CLI as usable and shows why the UI journey is blocked. A CLI-only objective can run.

## Shape and dispatch a request

“Why did report filtering change last week?” asks for an answer. “What would it take to fix the old link behavior?” asks for a proposal. “Fix it and open a draft PR” requests work. The intake skill recovers intent from the conversation, resolves repository facts itself and uses the effective permissions of the submitting principal. A configured Slack or tracker intake may create the same objective. A retry of the same upstream request returns its existing objective. Material follow-up changes remain attributable to their author.

For a routine request the card contains the desired observable outcome, the behavior to preserve, the affected product surface, one or more success checks and the delivery destination. The agent supplies reasonable implementation details. When two plausible interpretations would deliver different behavior, it asks about that specific choice and explains the effect. A direct, authorized instruction with sufficient scope can proceed immediately. A proposed brief created during brainstorming waits for dispatch.

Dispatch creates a durable objective. An admitted run records its execution owner, workspace, baseline and active policy. A playbook selects procedures for the work. The runtime can delegate bounded investigation or review when configured. Dependencies, results and human decisions attach to the objective so a later agent can recover the work without access to the first agent's private conversation. A progress request returns current facts. It must not create another attempt.

The public command for a single user gesture can span several protocol calls. The client keeps its logical dispatch identity until it has recovered the results of both `objective.submit` and `run.start`. It reuses the original idempotency key assigned to each individual operation on retry. For automated intake, persist these keys with the source event reference, or derive them deterministically in the adapter's own namespace. A disconnect after submission can then finish the missing start or retrieve the existing run. “Run this again” issued deliberately after completion gets a new run operation and keeps the original objective.

### Make the same decision across clients

| Input and context | Required interpretation | Visible recovery or next action |
| --- | --- | --- |
| “How does the exporter work?” or “Does PR 84 meet the rule?” | Answer from available authorized facts. A read-only interaction cannot authorize an edit, publication or decision. | Offer the observed state and any missing context. Users can request work explicitly. |
| “Investigate and tell me why export is slow” | Dispatch an objective with an investigation run. Its deliverable is findings. | Preserve the evidence and allow the user to dispatch implementation from the findings. |
| “Fix this and ship it” where the repo permits a PR, merge and deploy and the conversation supplies no endpoint | Apply the agreed default target for that intake, bounded by effective authority. If it has no default, ask which delivery action the user intends before performing an external effect. | Show the selected endpoint on the work card. Changing the endpoint is an amendment subject to policy. |
| “Looks good” in a discussion thread | Treat as feedback. A binding decision requires an explicit action, the scoped identity and an identified current candidate on a decision-capable surface. | Offer the selected candidate, effective rule and authorized decision operation. |
| A caller retries an intake event with different requested behavior under the same idempotency key | Report conflicting reuse. The original objective and its authority remain intact. | Link to the existing objective for permitted readers and use an explicit amendment or a new operation. |
| An active run awaits a fixture, owner response or mandatory review | Surface a waiting run with its blocker and responsible party. An operator pause and an unavailable prerequisite use different user-visible reasons. | Show which units can still proceed. A pause is reported as effective once the executor has acknowledged it according to the run contract. |
| A supplier returns measurements that cannot be compared | Mark the check `inconclusive`. A missing required surface or unavailable credential gives `unavailable`. A comparable observed mismatch gives `fail`. | Show the affected criterion and required repeat, setup or decision. Only a supported positive observation gives `pass`. |

Public clients must use the contract's run modes `investigate`, `implement` and `verify`, and the delivery actions `patch`, `pull_request`, `merge`, `deploy` and `rollback` where applicable. Client labels can be translated. Displaying an operation as complete requires an authoritative record of its outcome. A green check, an approved decision and a delivered change are three independently inspectable facts.

**J03 — Discovery and dispatch.** Ask for a plan and then ask to revise its scope. The proposal reflects both turns and there is no execution. Say “Ship this through a draft PR” and the card shows one objective with that target. Terminate the intake process between objective submission and run creation, then deliver the same intake event twice. Restore exactly one objective and one run. Repeat with the first start response lost after commit. A deliberate new attempt after completion produces a different run ID on the same objective.

**J04 — Scope changes.** Given an active change to filter behavior, a request to add a new sharing model presents the effect on scope, cost and acceptance. Accepted amendments are versioned and linked to affected runs. Prior work remains discoverable. Independent follow-up work can receive a separate objective.

## Ship a feature in a new project

An application owner asks for the first useful release of a command-line report exporter. “Read a local CSV and print the project totals as JSON. Give me a patch I can inspect.” The feature playbook reads the new project and the team's sample input. A Git project needs a real baseline revision. If its branch has no first commit, setup exposes the missing baseline and offers an explicit, owner-authorized initial commit. Two sample rows share a project and one amount is zero. The requested totals are clear. A malformed row is ambiguous. The agent asks whether to fail the export or skip that row. The owner chooses a nonzero exit with a useful row number.

The run implements a vertical slice, exercises the executable from its normal entry point with a valid file and a malformed file, and checks stdout, stderr and exit codes. The delivery card lists the initial artifact, commands, results, patch location and how to inspect the diff. The local patch target is fulfilled when the deliverable can be reopened from its receipt, including after worker cleanup. Publishing a package would require a separately authorized target. A team can use the same objective with a PR target and its own review policy.

**J05 — Greenfield acceptance.** Replay both inputs from a fresh checkout. Correct totals and malformed-row behavior satisfy the two criteria. The local artifact remains accessible and the record correctly names the local delivery destination.

## Correct a brownfield defect across two runtimes

Mina reports that clearing a date filter leaves an empty report list. The accepted outcome restores the unfiltered list, keeps historical filtered URLs working and preserves role-based visibility. A bug-fix run starts on a known base. It reproduces through the browser using stable test data for two roles. It records a baseline failure in an unrelated test and the accepted policy for that test.

The worker fixes the filter primitive, adds a deterministic regression and performs the before/after exercise. The new test must fail on the base for the specified symptom and pass on the candidate. A fixture boot error yields an inconclusive reproduction. The operating policy determines whether an independent reviewer or CI must replay the effect. An artifact expiration or lost browser login makes the affected check unavailable until fresh evidence is obtained. The worker reports the affected criteria and the owner able to restore access.

Mina closes her first terminal. A colleague opens another runtime and looks up the objective. The review card can present the following facts.

```text
Requested delivery      merge into main
Candidate               c2, PR 84
Clear filter            passed on c2, browser replay and recording available
Open old filtered URL   passed on c2
Visibility              two roles checked on c2
Known unrelated failure present on baseline and c2, existing repository waiver linked
Decision needed         repository maintainer may authorize merge of c2
```

The colleague can inspect the patch, replay the evidence or request changes. A client renders this preflight with `delivery.evaluate`, which creates no external effect. A person with read access to the evaluation sees the applicable rule and eligible decision owner. If a later commit replaces c2, Kiros marks the old decision and dependent checks inapplicable to the new candidate. The forge may merge only after the current candidate meets all effective requirements. The final receipt points to what the forge actually merged and the resulting revision.

**J06 — Brownfield evidence.** Use a fixture suite containing a previously failing test, an old passing test that now fails, a newly failing test and a disappeared historical test. The result names each case, its scope and its policy consequence. A waiver for the first cannot clear the remaining three.

**J07 — Cross-client decision.** A second client reads the same objective and evidence. A read-only identity cannot merge it. Change c2 to c3 after the approval screen opens. The merge request returns a stale-candidate result and the caller can refresh the card without losing the recorded history.

## Ship a performance change with a defensible number

A service owner asks, “Get search p95 below 200 ms on our standard catalog, and keep the result ordering.” The performance playbook captures the catalog version, workload distribution, cache policy, concurrency, hardware class, sampling protocol and a reference revision. The profile supplies a pre-agreed comparison protocol. The worker establishes the baseline before changing the implementation and preserves the raw samples. If the standard catalog is missing, it reports which measurement is blocked. A smaller developer dataset can inform investigation while the acceptance criterion stays open.

After implementation, the verifier repeats the workload under comparable conditions and checks result ordering on a deterministic fixture. The review card can say “Reference p95 260 ms, candidate p95 185 ms, target below 200 ms, three paired runs, sample series attached, ordering unchanged.” Those numbers are illustrative. If repeats disagree around the threshold, the card reports uncertainty and either runs permitted repetitions within budget or requests a bounded budget decision. Shipping follows the configured rule for this performance-sensitive change.

**J08 — Measurement integrity.** Change the dataset between the baseline and candidate runs. The result exposes the changed input and withholds a comparable verdict. On a matching rerun, passing the latency target while breaking result ordering still blocks the requested delivery.

## Close an investigation without a code change

A support agent submits a report that a desktop export drops its final row. Intake records the reported app version, a redacted example input and the observed file contents. The investigation playbook runs the same fixture on the reported version, the default branch and the released build. It identifies a correction already present on the default branch and confirms the reported version still fails. The output names the first verified fixed revision and the tested affected version, shows the replay and distinguishes release status from source status.

The investigation run can finish with a findings artifact and a link to the existing fix. Its delivery ceiling bounds possible actions. Returning findings requires no code-delivery action. The intake adapter may post a result to the original support thread only when its configured integration scope includes that action. If the original report was “ship a fix to customers,” the client continues to show the release criterion as outstanding, or records an explicitly accepted amendment and handoff to the release owner. A source-level confirmation does not satisfy a customer-release criterion.

**J09 — No duplicate PR.** Given a valid existing fix, produce one findings receipt and zero implementation PRs. Given a report that cannot be reproduced with the supplied data, return the tested conditions, remaining uncertainty and the next specific evidence needed. Avoid classifying the reported behavior as fixed from an unsuccessful reproduction.

## Deliver a multi-repository campaign

A platform engineer requests a client library upgrade across twelve services. A campaign client maintains the inventory, one campaign objective and one scoped child per repository. It persists the campaign-to-child mapping and release-wave conditions itself. It accesses each child through the public Kiros protocol using authorization for that child scope. The parent records the compatibility goal and rollout policy. Each child inherits the common acceptance requirement, resolves its local profile, worktree, owner and deployment boundary, and reports its own result.

The campaign releases two pilot services first. The remaining ten wait for the pilot's health observation to complete. One service already runs the new library and returns a verified existing-state result. One service lacks an integration fixture and asks its owner for a decision. A third has submitted a PR and waits on its usual approval. The campaign view reports these outcomes separately with links to their owning repos. Work outside the dependency chain may proceed within concurrency and spending limits. A member can see aggregate progress and only the child details their workspace permissions allow.

After a worker reconnects, it reconciles the child objective, revision and remote delivery receipt. Replaying a campaign trigger must not duplicate existing children, PRs or releases. A policy owner can pause future waves and continue authorized observations of work already delivered. Completion requires each required repo to meet its stated endpoint or carry a specifically authorized exception under the campaign policy. The final report names residual exceptions, owners and delivery destinations.

**J10 — Campaign rollout.** Replay the same trigger, then interrupt the coordinator after the first pilot PR merges. The restored campaign links the same children and one pilot merge. Subsequent waves remain held until the specified health observation. A missing fixture in one independent child does not invalidate completed deliveries.

**J11 — Team visibility.** Open the campaign from an identity without access to one child project. The response follows organization policy for aggregates and redaction. Source artifacts remain protected by the destination's access rules.

## Recover after delivery or interrupted publication

A deployment was authorized for release R and the network disconnects after the worker submits the promotion. The run records the operation identity and the last confirmed state. On reconnect, the adapter queries the destination using its operation identity or stable release reference. An observed promotion receipt completes the original delivery. A confirmed absence can permit a safe retry. An ambiguous remote result stays unresolved until a trusted actor or adapter reconciles it.

The release monitor later observes that R exceeds the configured error budget. The owner sees the affected release, signal, monitoring window, last known healthy release and the action authorized by policy. If the profile grants an automated rollback for this class, the release adapter can perform it. Otherwise a release owner decides. A rollback is a separate auditable delivery referencing the original release. Its completion includes a receipt and a fresh health observation. The original delivery remains in the history. An engineering follow-up can add a regression check or revise the rollout policy and be evaluated on later deliveries.

**J12 — Uncertain publication.** Drop the response after a successful remote promotion. Recovery either finds the original receipt or reports an unresolved handoff. The destination sees only one promotion for the operation.

**J13 — Release recovery.** Cross the error-budget threshold in a controlled environment. Verify that only authorized action occurs, the rollback targets the expected release, the receipt identifies who or what acted and the recovery report shows whether health returned. An expired rollback authorization causes a new decision.

## Improve the factory and build on it

A team sees seven fixture-preparation interruptions across twenty eligible runs. The friction view groups them by cause, identifies affected objectives and links the profile and driver versions. An owner asks for an improvement objective. It adds a reusable fixture command, runs both the old and new preparation procedures on representative setups and proposes a versioned profile update. A different repo using another framework can keep its own driver.

The team accepts a candidate for a controlled rollout. On the next twenty eligible runs, it reviews interruptions per eligible run, preparation time, human interventions, quality and total cost. “Three interruptions in twenty eligible runs” is attributable to that observation window. A claim of general improvement requires comparable case mix and adequate evidence. The owner can revert the driver version if a new failure emerges. The record distinguishes an implemented change, rollout, measured effect and the decision to keep or revert it.

When a candidate changes shared policy, budgets or verification rules, it must travel through the governing owner's review path. A playbook can propose an update and supply supporting evidence. The currently running objective continues to use its applicable policy and check version rules. Past delivery receipts remain interpretable.

An integration author can build a Slack intake and a release dashboard against the same operations used by the terminal. The intake maps an authenticated event to a scoped objective and source link. The dashboard reads authorized objective state, retrieves evidence pointers and submits decisions only for actors with authority. Each client handles redelivery and version changes explicitly. A client may render a simpler experience, but it must preserve the difference between observed and proposed delivery, missing and passed evidence, and permission to view and permission to act.

**J14 — Improve at the owning layer.** A recorded friction leads to one linked change, its reviewer, its rollout version and a measured outcome. A local change stays local until a shared destination explicitly accepts it. Changing a checking rule cannot retroactively qualify a completed candidate for delivery.

**J15 — Third-party experience.** Submit through a bot, reopen through another runtime and render on a dashboard. All three expose the same authorized objective, revision and delivery outcome. Repeating an event gives the same logical operation. Readers can identify and recover from an access denial, a stale view and an unsupported capability.

**J16 — Pause, budget and takeover.** Pause during execution, exhaust a bounded retry budget or remove a worker. Surface the last confirmed effect, preserved outputs, responsible owner and next allowed action. Distinguish a pause request from confirmed quiescence. Resuming must respect completed effects, current authority and outstanding limits.

## Release acceptance for these journeys

Each acceptance scenario has a persistence requirement. A client reading objective history after the initiating process exits must be able to recover the records below, subject to access and retention policy. Runtime-specific transcripts can supplement those records.

| ID | Fixture and trigger | Required observable record | Failure branch to exercise |
| --- | --- | --- | --- |
| J01 | Install twice in a two-package repository with existing rules. Open a second clone. | Versioned profile, preserved custom content, package-specific readiness result and selected delivery boundary. | A conflicting setting is surfaced with its owning file or policy. |
| J02 | Disable UI fixture access while leaving the CLI fixture working. | Per-capability readiness and the missing owner action. | A CLI run can finish while UI evidence remains unavailable. |
| J03 | Discuss, revise, then dispatch and replay one authorized source event. | One submitted objective and one logical dispatch. Discussion alone produces no worker claim. | A changed submission under a reused operation key returns a conflict. |
| J04 | Amend the behavioral scope of an active request. | New scope version with actor, acceptance differences and affected work. | Reject or withdraw the amendment and retain the prior effective scope. |
| J05 | Ship the first CLI feature as a local patch. | Candidate-specific evidence for valid and malformed input, plus a retrievable patch receipt. | Cleanup the worktree and retrieve the deliverable again. |
| J06 | Run the same suite before and after a filter fix. | Named baseline, candidate and per-check comparison with authorized disposition for known debt. | Fail, omit or remove a required check and confirm that the gate identifies it. |
| J07 | Open a review in another runtime and advance the candidate. | Decision trace for the exact subject and evidence references. | A stale or unauthorized decision produces no merge effect. |
| J08 | Repeat a workload on the same fixtures, then change the dataset. | Measurement protocol, versions, raw samples, aggregate and independent ordering check. | Incompatible samples are inconclusive. An ordering regression blocks delivery. |
| J09 | Investigate a reported bug fixed on trunk but still present in the reported release. | Findings, tested revisions, reproducible observation and existing-fix reference. | An unresolved production target remains visible even if trunk passes. |
| J10 | Interrupt a twelve-target rollout after a pilot merge. | Durable child mapping, external receipts, dependency and cohort progress. | Replayed triggers leave the existing children and deliveries intact. |
| J11 | Query a campaign as a restricted member. | Redacted projection consistent with organization policy. | An evidence link from a restricted child cannot grant access. |
| J12 | Lose the acknowledgement after a release promotion. | Recorded operation identity, reconciled destination receipt or explicit unknown outcome. | A second delivery remains withheld while the first outcome is ambiguous. |
| J13 | Break the release health criterion under a rollback policy. | Original deploy receipt, rollback decision or policy authorization, rollback receipt, fresh health evidence. | Expire the authorization before rollback and require a new decision. |
| J14 | Promote a fixture improvement into one shared profile. | Grouped friction, owner, accepted change, rollout version and eligible-run measurement. | Unrelated scopes and historical verdicts keep their own versions. |
| J15 | Submit, read and decide through three clients. | One objective trace with attributable actors and candidate-specific receipts. | Denied access, stale revisions and unsupported capabilities give actionable client outcomes. |
| J16 | Pause, terminate or exhaust a worker, then resume elsewhere. | Durable last confirmed effect, reason for interruption, remaining budget and permitted next action. | Reconciliation precedes any retry of an externally visible operation. |

An independent team must be able to exercise J01–J16 with a fresh project clone, a disposable workspace and test doubles for external delivery destinations. A real forge, CI and second agent runtime must additionally pass the cross-client delivery and stale-candidate journeys against a representative repo. A hosted implementation must also pass the multi-repo, visibility and uncertain-publication journeys through its normal user-facing integrations. The operator records the observed output and durable receipt for each acceptance ID. A synthetic fixture with a passing assertion describes the behavior tested. Each reported result identifies which integration actually supplied it.

## Try your implementation from another client

The [intake probe](../contracts/probe-client.py) exercises the registry-facing part of J15 against an independently supplied `kiros rpc`. Install the [Python dependencies](../contracts/requirements.txt) in a virtual environment. Authenticate the CLI to a disposable workspace and repository with objective read/write access. From the specification checkout, run the following with your executable and registry IDs.

```sh
python contracts/probe-client.py --cli /path/to/kiros \
  --workspace sandbox --repository reports-fixture
```

Each invocation prints a unique namespace. To name a trial, pass `--namespace` with a fresh value. If your integration has a registered source binding, add `--source-system <registered-id>` to test redelivery of the same event under a new write key. The probe submits one objective, amends it, rejects conflicting keys and stale writes, and restores the original specification as a third revision. It reads all three revisions, checks replay receipts and validates the wire envelopes. A passing run prints the objective ID and revision numbers and exits 0. The three revisions remain in the disposable registry for inspection. Its RPC calls are limited to discovery and objective intake.
