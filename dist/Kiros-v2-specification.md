# Kiros v2 implementation specification

**English implementation contract · December 2026**

An engineer can ask for a change in their existing terminal, give it a delivery boundary, and return to an observed result. The team can implement the first round trip with local JSON RPC, two terminal processes and a disposable repository. The specification covers the same objective through shared runners, independent verification, approvals, delivery and continuous improvement. The accompanying source package provides the schemas, SQL, examples, acceptance probe, terminal skills and pinned sources.

## Reading order

1. [Product and shipping workflow](#1-product-and-shipping-workflow)
2. [User journeys and decisions](#2-user-journeys-and-decisions)
3. [Installation and playbooks](#3-installation-and-playbooks)
4. [Public protocol](#4-public-protocol)
5. [Runtime and delivery hosts](#5-runtime-and-delivery-hosts)
6. [Building an extension](#6-building-an-extension)
7. [Implementation and migration](#7-implementation-and-migration)
8. [Release acceptance](#8-release-acceptance)
9. [Upstream reuse](#9-upstream-reuse)

## 1. Product and shipping workflow

**Release target · English public interface · Normative user behavior**

An engineer asks for a change once and can return when a product decision, an access decision or a delivery result needs attention. Kiros gives the person control over the outcome, the agent control over the investigation, and the delivery system control over the effects it can actually authorize. Measure success by useful changes delivered per engineer-week, engineer attention per accepted change, and the quality of the software that ships.

The design target is an engineer who can ship a change without writing its code or reading its diff line by line. The agent authors the change. The reviewer can judge the behavior from a running example, check the evidence against the requested outcome, or inspect the underlying diff. A team decides which classes of change can ship unattended. Every repeat intervention is a candidate for improving the factory.

### The product people receive

| Component | Owner | Observable function |
| --- | --- | --- |
| Setup and intake skills | Kiros distribution, installed per agent | Discover the repo, configure it, turn a request into an objective and return a durable receipt. English instructions ship with the project. |
| Repository profile and pack lock | Project maintainers | Describe available runtimes, commands, checks, review requirements, workflows and budgets. A clean clone can explain the effective configuration. |
| Local control plane and CLI | Kiros core | Record work, admit runs, enforce grants, coordinate workers, evaluate delivery and serve machine-readable state. Local use starts without a hosted account. |
| Runtime and workspace adapters | Provider or organization | Allocate an isolated workspace, start or attach a supported agent, pass a brief, stop work and recover sessions. Codex and Claude Code are release targets. Cursor or another runtime advertises the capabilities its adapter actually implements. |
| Verifiers and delivery adapters | Project or provider | Execute checks against an identified subject, persist evidence and submit authorized effects to the forge or release system. |
| Hosted service | Reference deployment or compatible provider | Offer the same contract to multiple users, runners, CI and bots with workspace ownership, repository access, role enforcement, shared artifacts and event replay. |
| Improvement queue | Individual, project or organization | Track repeated friction, propose an improvement at the right scope and measure whether later runs benefit. |

The reusable primitive is an objective and its verifiable outcome. A terminal session, ticket, PR, model, workflow graph or dashboard can be replaced while the objective keeps its identity. A builder can integrate just intake, just evidence, or the complete delivery loop.

### One change from conversation to shipment

A maintainer reports that clearing a filter hides all reports. Existing bookmarked filters and visibility permissions must still work. In the example repository, a draft PR is allowed, merge requires independent journey evidence plus protected CI and a maintainer decision for changes under `reports/`. Deploy belongs to the release team.

1. **Shape.** The conversational skill reads nearby code, existing tests and project conventions. It offers an editable card with the requested outcome, affected surface, acceptance criteria, preserved behaviors, delivery ceiling and relevant unknowns. A request to explain the bug stays conversational. In this example the maintainer says, “Fix it, open a draft, and merge once I approve.” Saying only “Fix it and open the PR” would finish at the draft receipt.
2. **Submit.** The client submits once and returns the stable objective ID, current revision, runner status and next action. An intake bot records the source coordinates to deduplicate repeated deliveries. Product ambiguity becomes one question with the consequence of each answer. A valid standing intake policy can dispatch unattended work.
3. **Plan.** The owner selects the bug-fix playbook, records the expected observation for each criterion and identifies the clean base. Discover who already owns related work. Reuse an existing fix when it satisfies the request. Record a no-change outcome when the target already behaves correctly.
4. **Run.** The controller admits the run within its budget, allocates a checkout and lease, and starts the chosen runtime. The agent reproduces the bug, identifies its cause, adds the smallest deterministic regression that fails for that cause and corrects it. A scoped subagent can investigate another caller while the owner integrates the result.
5. **Evaluate.** The verifier runs the same user journey against reference and candidate with stable test data. It records observable values, test inventory, the exact revision and replay instructions. An independent verifier can use the same contract. Missing prerequisites produce a visible obstacle with a recovery action. A draft can be shared according to the policy governing the PR action.
6. **Decide.** The maintainer receives a short card. “Clearing the filter displays four permitted reports, opening the saved filter displays two, restricted reports remain hidden.” Each line opens its evidence. The card identifies the target, outstanding review, cost so far and the next externally visible effect. Approval names one action and subject.
7. **Deliver.** The adapter checks the current forge state, evaluates policy and invokes the conditional merge. A moving target triggers reevaluation. A remote timeout leaves a persistent delivery to reconcile. The completion receipt links the observed merge commit. A later deployment creates its own delivery with an artifact digest and environment.
8. **Improve.** The agent records that creating the role-specific test data took two manual interventions. A project maintainer can promote this to a separate objective that adds a fixture command. The factory can then compare intervention rates on subsequent eligible runs.

The operator can close the terminal after submission and resume from a different authorized client. A client reading an objective shows the latest accepted intent, active run, verified subject, requested and achieved delivery, open decisions and the next responsible party. It distinguishes waiting for compute, an external service or a person.

```mermaid
flowchart LR
    I["Terminal or intake bot"] --> O["Objective and stop point"]
    O --> R["Dispatch a pinned playbook"]
    R --> W["Worker produces a candidate"]
    W --> V["Collect check results"]
    V --> D{"Requested action eligible?"}
    D -->|Yes| P["Delivery adapter"]
    D -->|Missing decision or proof| H["Named owner and next action"]
    H --> V
    P --> S["Observed receipt"]
    S --> F["Record friction"]
    F -->|Accepted improvement| O
```

### What users authorize

| Moment | What the person or policy sees | What assent grants |
| --- | --- | --- |
| Install | Proposed tracked files, detected capabilities with provenance, initial delivery rights, state location and sharing | The specified local installation. Connecting an external provider uses its own identity flow. |
| Dispatch | Target repo, intent revision, acceptance criteria, runtime, budget and stop point | One scoped run under the selected profile. A standing intake policy must bind the trusted source, project and class of work. |
| Question | Needed decision, options, suggested choice, consequence, blocking unit and evidence | The selected answer for the referenced question. Changing accepted scope creates a new objective revision. |
| Review | Current subject, evidence by criterion, existing debt, independent signals and remaining unknowns | A review verdict. Delivery authority separately determines who may request or approve an effect. |
| Deliver | Actor, repo, target ref or environment, exact subject, checks, requested action and recovery path | One eligible delivery to that target. Forge and deployment protections also apply. |
| Improve | Friction recurrence, affected scope, proposed remedy, owner, evaluation and rollback | An improvement objective. Making its result a team default uses normal project governance. |

Grant each action explicitly. A ceiling bounds how far the work is allowed to go. The actual actions available are the intersection of the user's dispatch grant, repository profile, current organizational policy, adapter capabilities and provider rights. A merge allowance does not confer deploy or rollback authority. A solo maintainer can assign multiple roles to one identity when the effective rules permit it. Independent review needs a different eligible identity and execution context.

### Minimum data people must be able to recover

| Record | Semantics and identity |
| --- | --- |
| Objective | One workspace and repository, stable ID, immutable numbered revisions. Each revision holds intention, scoped outcome, criteria with stable IDs, compatibility obligations and stop point. Criteria describe outcomes. Tests or reviewers supply the observation. |
| Run | One immutable objective revision, base, current candidate, isolated execution, runtime, pinned configuration and playbook, limits and attempt history. Continuing a completed or failed run creates a related run. |
| Unit | A step in a run's internal plan with one owner, dependencies and result references. Small runs may use one unit. Units support parallelism. Cross-repository work uses linked objectives with separate policies. |
| Evidence | Immutable attestation against a precise subject and criterion or check, made by an authenticated producer. Carries result, scope of observation, replay method and artifact references. Eligibility for delivery is computed for the current subject. |
| Decision | A question with scope and options, or an approval bound to a single action, target, revision and effective policy. The answer records identity, time, reason and affected work. |
| Delivery | One attempted externally visible result with its own idempotency key, target and observed remote receipt. Run completion and target shipment have separate records. |
| Friction and improvement | What happened, which run and version exposed it, how often the opportunity occurred and which improvement addressed it. New occurrences stay attributable after a change. |

Long-running operations expose a receipt and can be re-read after disconnect. The event feed is resumable. Clients display provider results separately from an agent's narrative. Timestamps are UTC and repositories have logical IDs independent of local folders.

### Investigation and workflow selection

Default routing pairs bugs with reproduction, features with a vertical slice, refactors with characterization, performance work with before/after measurement, and explicitly dispatched research with investigation. The evidence needed to satisfy the request determines the workflow. A task may start as investigation and produce either an answer, a reproducer or a proposed implementation. A promotion that adds effects beyond the granted scope requires a new grant. Playbook selection and switches appear in the run history with a reason.

The owner frames a plan before expensive execution. It records observable outputs and dependencies only when useful. A dependency names the result a downstream unit consumes. Overlapping files inform scheduling and integration. A dependent implementation waits for a verified upstream revision actually available on its base. Cycles are rejected with the path. On a conflict, preserve both candidate refs, refresh the target, resolve in an isolated checkout and repeat affected checks. Failure or cancellation upstream leaves the blocked item and cause visible. No new capacity is consumed while all its units wait.

Use parallel agents when distinct outputs can be integrated, or when independent review is required. The parent records the grant, scope, budget, cancellation policy and referenced artifacts for each child. A child cannot widen authority or increase the parent's aggregate budget. An adapter without delegation uses a supported sequential path if independence requirements still hold. Otherwise the UI identifies the required verifier or capability. Project configurations select models by available role and capability; example model names in imported files remain upstream content.

### Trust that permits delivery

1. **Repository memory.** Treat the directory structure as the agent's map of the domain. When a broken pattern turns up, search its callers and sibling implementations, replace each confirmed occurrence within scope, and put the invariant behind an API, type, lint or test. Track remaining occurrences outside the grant as linked work. A deterministic regression should fail for the original reason and pass for the fix. For refactors, capture existing callers' behavior before moving code. Teams can keep comments for external constraints or history and enforce a stricter local convention through their profile.
2. **Reproducible environment.** A verifier can check prerequisites, start a clean instance, seed a known identity and dataset, exercise a public entry point and clean up its own resources. Persist evidence before cleanup. Concurrent runs get separate ports, workspaces and mutable fixtures. A worktree alone does not isolate a shared database.
3. **Before and after.** For a reproducible defect, require an observation of the original failure for the intended reason and success on the fix. Record cases that were already failing, newly failing checks, missing/renamed baseline checks and changes to check bodies or coverage. An environment crash is inconclusive. An intermittent issue carries trial counts and conditions until it has a stable reproducer. Policy decides what is sufficient.
4. **Human-readable evidence.** The operator sees an expected value beside the observed value, a revision and a replay action. A UI can add a video of the interaction, an API can show a response, a CLI can show output and exit status, and a migration can show invariants or reconciled counts. Visual evidence describes only the exercised path. Artifact access and retention apply to every attachment.
5. **Independent checks.** Protected CI and an independently granted verifier can attest to the candidate. A changed verifier, acceptance criterion or ruleset must be visible to the reviewer. Candidate edits cannot lower the rules that govern the delivery of those edits. A waiver carries the missing proof, granting authority, expiry and scope; checks marked mandatory and unwaivable stay blocking.
6. **Selective depth.** Property-based UI exploration can use Bombadil to discover a counterexample. Record the trace, attempt replay and promote a stable case to regression coverage. A TLA+ model can explore ownership transitions after a crash. A Lean proof can justify a formalized invariant. Their outputs use the ordinary evidence contract with explicit assumptions. None is a universal installation dependency.

### Autonomous operation and interruption

The operator selects reversible work, a spending envelope and a delivery ceiling separately. Support at least local patch, draft PR, conditional merge and explicitly configured delivery to a named environment. Hosted use authenticates each participant and supports organization constraints plus narrower repository policy. The local process can run under one operating-system user. A chat message, an arbitrary JSON actor field or a copied playbook cannot mint privileges.

Pause preserves state and stops new work from being admitted. The holder checkpoints or the lease expires. Resume starts from the last durable checkpoint with a fresh lease when necessary. Cancellation fences future writes and requests cleanup. A request already accepted by an external provider is reconciled, linked and surfaced, including any needed compensating action. Rollback uses an explicit authorized delivery against a known artifact or revision and its own eligibility checks.

An investigation may finish with an answer or “already fixed on target.” An implementation can finish with checks unavailable, a staged patch or a PR awaiting review. Status reports the achieved outcome and remaining work honestly. A product can declare “shipped” only when the evidence of its selected destination exists, including the actual merge or environment receipt where requested.

### Continuous improvement

A friction records a cause, context and impact. Confirmation of an improvement needs a stated denominator and observation window for the eligible runs. Default to the smallest effective remedy. Fix product behavior and guard it in the repository. Fix startup and fixtures in a named capability. Fix a repeated sequence in the playbook pack. Put a rule requiring human judgment in versioned, scoped project guidance. Keep the event history and decisions in the registry. Sharing occurs only at the selected scope and with access to the underlying artifact.

A maintainer can group occurrences, archive noise or open an improvement with linked examples. Evaluation pins the old and new profile or pack, selects representative tasks and at least one counterexample, and registers the promotion rule before running. A new check must detect the original issue and accept a known-good case. An efficiency improvement must show its effect on comparable opportunities. Record inconclusive outcomes, regressions and rollbacks. Organization adoption requires an explicit pack version and rollout, with repositories able to see the diff and retain a permitted pin.

### Team acceptance

A user with a supported runtime can install and ship using their own terminal. A separate team can operate Kiros with a shared service and their own runners. A third party can submit work, render decisions or verify a candidate using the published protocol alone. All three must handle interruptions, a stale candidate and a missing verifier consistently. The package's detailed release tests cover those paths. [User journeys](../docs/user-journeys.md) · [Acceptance catalog](../docs/acceptance.md) · [Integration contract](../docs/integration-contract.md)

## 2. User journeys and decisions

Kiros carries a change from a request to the delivery point its owner has authorized. A person working alone can keep the entire process on one machine. A team can divide intake, execution, review and delivery between its existing tools. In both cases someone arriving halfway through the work must be able to answer five questions. What was requested? What is running? What result exists? What can ship? Who needs to act?

The journeys below specify observable product behavior. Example names, timings, messages and revision labels are illustrative. A runtime may render the same facts in a terminal, an issue, a decision inbox or a service response. A client must identify examples, estimates and missing data separately from observed results.

### What the user can expect

| At this moment | User-visible result |
| --- | --- |
| Asking a question | An answer, with relevant sources. Asking what a change might cost leaves the queue untouched. |
| Exploring an idea | A working draft that can be revised or discarded. The agent identifies the decision that would change the work. |
| Asking for work | An objective with a stable reference, its intended outcome, scope, acceptance criteria and delivery target. Explicit work instructions or an authorized intake rule can submit it. |
| Running | The current action, its owner, dependencies and most recent progress. Closing the terminal preserves the objective. A client distinguishes a connected local foreground worker from a worker that can continue in the background. |
| Needing a decision | A concrete choice, a recommendation with reasoning, the actor authorized to decide and the consequence of each answer. |
| Delivering | The exact artifact, revision or release, the destination, the authority used and the recorded result from the destination. |
| Learning | A recorded friction, a proposed change with an owner and an evaluation that shows whether it helped subsequent work. |

#### Four product decisions

| Decision | Approaches considered | Kiros v2 behavior and reason |
| --- | --- | --- |
| Onboarding | Complete policy questionnaire at install, or discover the repo and establish only the choices needed to start. | Discover first. Show the effective delivery boundary and storage scope before activation. Ask about missing capabilities when the affected action is requested. This keeps local adoption small and gives teams an inspectable policy. |
| Shaping | Give each idea a full specification, or submit from the conversation once the outcome is clear. | Scale the brief to uncertainty. A one-line fix can fit in one card. A multi-repo change can have children and dependency results. A research question can end with findings. An information request by itself spends no worker budget. |
| Autonomy | Pick one level for the whole factory, or grant specific actions in context. | Use named actions, target and task class. A team may allow edits and PR creation, delegate routine merges and reserve production promotion for a release owner. Each decision view shows the effective rule in plain English. |
| Improvement | Automatically promote every observation to shared instructions, or propose a change at the place that owns the failure. | Start with a scoped observation and an owner. Repeated setup failures can justify fixing a driver. A product invariant belongs in the code and tests. A behavioral experiment can justify a new playbook version. Sharing and promotion follow the destination's policy. |

### Install into an existing project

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

### Shape and dispatch a request

“Why did report filtering change last week?” asks for an answer. “What would it take to fix the old link behavior?” asks for a proposal. “Fix it and open a draft PR” requests work. The intake skill recovers intent from the conversation, resolves repository facts itself and uses the effective permissions of the submitting principal. A configured Slack or tracker intake may create the same objective. A retry of the same upstream request returns its existing objective. Material follow-up changes remain attributable to their author.

For a routine request the card contains the desired observable outcome, the behavior to preserve, the affected product surface, one or more success checks and the delivery destination. The agent supplies reasonable implementation details. When two plausible interpretations would deliver different behavior, it asks about that specific choice and explains the effect. A direct, authorized instruction with sufficient scope can proceed immediately. A proposed brief created during brainstorming waits for dispatch.

Dispatch creates a durable objective. An admitted run records its execution owner, workspace, baseline and active policy. A playbook selects procedures for the work. The runtime can delegate bounded investigation or review when configured. Dependencies, results and human decisions attach to the objective so a later agent can recover the work without access to the first agent's private conversation. A progress request returns current facts. It must not create another attempt.

The public command for a single user gesture can span several protocol calls. The client keeps its logical dispatch identity until it has recovered the results of both `objective.submit` and `run.start`. It reuses the original idempotency key assigned to each individual operation on retry. For automated intake, persist these keys with the source event reference, or derive them deterministically in the adapter's own namespace. A disconnect after submission can then finish the missing start or retrieve the existing run. “Run this again” issued deliberately after completion gets a new run operation and keeps the original objective.

#### Make the same decision across clients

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

### Ship a feature in a new project

An application owner asks for the first useful release of a command-line report exporter. “Read a local CSV and print the project totals as JSON. Give me a patch I can inspect.” The feature playbook reads the new project and the team's sample input. A Git project needs a real baseline revision. If its branch has no first commit, setup exposes the missing baseline and offers an explicit, owner-authorized initial commit. Two sample rows share a project and one amount is zero. The requested totals are clear. A malformed row is ambiguous. The agent asks whether to fail the export or skip that row. The owner chooses a nonzero exit with a useful row number.

The run implements a vertical slice, exercises the executable from its normal entry point with a valid file and a malformed file, and checks stdout, stderr and exit codes. The delivery card lists the initial artifact, commands, results, patch location and how to inspect the diff. The local patch target is fulfilled when the deliverable can be reopened from its receipt, including after worker cleanup. Publishing a package would require a separately authorized target. A team can use the same objective with a PR target and its own review policy.

**J05 — Greenfield acceptance.** Replay both inputs from a fresh checkout. Correct totals and malformed-row behavior satisfy the two criteria. The local artifact remains accessible and the record correctly names the local delivery destination.

### Correct a brownfield defect across two runtimes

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

### Ship a performance change with a defensible number

A service owner asks, “Get search p95 below 200 ms on our standard catalog, and keep the result ordering.” The performance playbook captures the catalog version, workload distribution, cache policy, concurrency, hardware class, sampling protocol and a reference revision. The profile supplies a pre-agreed comparison protocol. The worker establishes the baseline before changing the implementation and preserves the raw samples. If the standard catalog is missing, it reports which measurement is blocked. A smaller developer dataset can inform investigation while the acceptance criterion stays open.

After implementation, the verifier repeats the workload under comparable conditions and checks result ordering on a deterministic fixture. The review card can say “Reference p95 260 ms, candidate p95 185 ms, target below 200 ms, three paired runs, sample series attached, ordering unchanged.” Those numbers are illustrative. If repeats disagree around the threshold, the card reports uncertainty and either runs permitted repetitions within budget or requests a bounded budget decision. Shipping follows the configured rule for this performance-sensitive change.

**J08 — Measurement integrity.** Change the dataset between the baseline and candidate runs. The result exposes the changed input and withholds a comparable verdict. On a matching rerun, passing the latency target while breaking result ordering still blocks the requested delivery.

### Close an investigation without a code change

A support agent submits a report that a desktop export drops its final row. Intake records the reported app version, a redacted example input and the observed file contents. The investigation playbook runs the same fixture on the reported version, the default branch and the released build. It identifies a correction already present on the default branch and confirms the reported version still fails. The output names the first verified fixed revision and the tested affected version, shows the replay and distinguishes release status from source status.

The investigation run can finish with a findings artifact and a link to the existing fix. Its delivery ceiling bounds possible actions. Returning findings requires no code-delivery action. The intake adapter may post a result to the original support thread only when its configured integration scope includes that action. If the original report was “ship a fix to customers,” the client continues to show the release criterion as outstanding, or records an explicitly accepted amendment and handoff to the release owner. A source-level confirmation does not satisfy a customer-release criterion.

**J09 — No duplicate PR.** Given a valid existing fix, produce one findings receipt and zero implementation PRs. Given a report that cannot be reproduced with the supplied data, return the tested conditions, remaining uncertainty and the next specific evidence needed. Avoid classifying the reported behavior as fixed from an unsuccessful reproduction.

### Deliver a multi-repository campaign

A platform engineer requests a client library upgrade across twelve services. A campaign client maintains the inventory, one campaign objective and one scoped child per repository. It persists the campaign-to-child mapping and release-wave conditions itself. It accesses each child through the public Kiros protocol using authorization for that child scope. The parent records the compatibility goal and rollout policy. Each child inherits the common acceptance requirement, resolves its local profile, worktree, owner and deployment boundary, and reports its own result.

The campaign releases two pilot services first. The remaining ten wait for the pilot's health observation to complete. One service already runs the new library and returns a verified existing-state result. One service lacks an integration fixture and asks its owner for a decision. A third has submitted a PR and waits on its usual approval. The campaign view reports these outcomes separately with links to their owning repos. Work outside the dependency chain may proceed within concurrency and spending limits. A member can see aggregate progress and only the child details their workspace permissions allow.

After a worker reconnects, it reconciles the child objective, revision and remote delivery receipt. Replaying a campaign trigger must not duplicate existing children, PRs or releases. A policy owner can pause future waves and continue authorized observations of work already delivered. Completion requires each required repo to meet its stated endpoint or carry a specifically authorized exception under the campaign policy. The final report names residual exceptions, owners and delivery destinations.

**J10 — Campaign rollout.** Replay the same trigger, then interrupt the coordinator after the first pilot PR merges. The restored campaign links the same children and one pilot merge. Subsequent waves remain held until the specified health observation. A missing fixture in one independent child does not invalidate completed deliveries.

**J11 — Team visibility.** Open the campaign from an identity without access to one child project. The response follows organization policy for aggregates and redaction. Source artifacts remain protected by the destination's access rules.

### Recover after delivery or interrupted publication

A deployment was authorized for release R and the network disconnects after the worker submits the promotion. The run records the operation identity and the last confirmed state. On reconnect, the adapter queries the destination using its operation identity or stable release reference. An observed promotion receipt completes the original delivery. A confirmed absence can permit a safe retry. An ambiguous remote result stays unresolved until a trusted actor or adapter reconciles it.

The release monitor later observes that R exceeds the configured error budget. The owner sees the affected release, signal, monitoring window, last known healthy release and the action authorized by policy. If the profile grants an automated rollback for this class, the release adapter can perform it. Otherwise a release owner decides. A rollback is a separate auditable delivery referencing the original release. Its completion includes a receipt and a fresh health observation. The original delivery remains in the history. An engineering follow-up can add a regression check or revise the rollout policy and be evaluated on later deliveries.

**J12 — Uncertain publication.** Drop the response after a successful remote promotion. Recovery either finds the original receipt or reports an unresolved handoff. The destination sees only one promotion for the operation.

**J13 — Release recovery.** Cross the error-budget threshold in a controlled environment. Verify that only authorized action occurs, the rollback targets the expected release, the receipt identifies who or what acted and the recovery report shows whether health returned. An expired rollback authorization causes a new decision.

### Improve the factory and build on it

A team sees seven fixture-preparation interruptions across twenty eligible runs. The friction view groups them by cause, identifies affected objectives and links the profile and driver versions. An owner asks for an improvement objective. It adds a reusable fixture command, runs both the old and new preparation procedures on representative setups and proposes a versioned profile update. A different repo using another framework can keep its own driver.

The team accepts a candidate for a controlled rollout. On the next twenty eligible runs, it reviews interruptions per eligible run, preparation time, human interventions, quality and total cost. “Three interruptions in twenty eligible runs” is attributable to that observation window. A claim of general improvement requires comparable case mix and adequate evidence. The owner can revert the driver version if a new failure emerges. The record distinguishes an implemented change, rollout, measured effect and the decision to keep or revert it.

When a candidate changes shared policy, budgets or verification rules, it must travel through the governing owner's review path. A playbook can propose an update and supply supporting evidence. The currently running objective continues to use its applicable policy and check version rules. Past delivery receipts remain interpretable.

An integration author can build a Slack intake and a release dashboard against the same operations used by the terminal. The intake maps an authenticated event to a scoped objective and source link. The dashboard reads authorized objective state, retrieves evidence pointers and submits decisions only for actors with authority. Each client handles redelivery and version changes explicitly. A client may render a simpler experience, but it must preserve the difference between observed and proposed delivery, missing and passed evidence, and permission to view and permission to act.

**J14 — Improve at the owning layer.** A recorded friction leads to one linked change, its reviewer, its rollout version and a measured outcome. A local change stays local until a shared destination explicitly accepts it. Changing a checking rule cannot retroactively qualify a completed candidate for delivery.

**J15 — Third-party experience.** Submit through a bot, reopen through another runtime and render on a dashboard. All three expose the same authorized objective, revision and delivery outcome. Repeating an event gives the same logical operation. Readers can identify and recover from an access denial, a stale view and an unsupported capability.

**J16 — Pause, budget and takeover.** Pause during execution, exhaust a bounded retry budget or remove a worker. Surface the last confirmed effect, preserved outputs, responsible owner and next allowed action. Distinguish a pause request from confirmed quiescence. Resuming must respect completed effects, current authority and outstanding limits.

### Release acceptance for these journeys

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

### Try your implementation from another client

The [intake probe](../contracts/probe-client.py) exercises the registry-facing part of J15 against an independently supplied `kiros rpc`. Install the [Python dependencies](../contracts/requirements.txt) in a virtual environment. Authenticate the CLI to a disposable workspace and repository with objective read/write access. From the specification checkout, run the following with your executable and registry IDs.

```sh
python contracts/probe-client.py --cli /path/to/kiros \
  --workspace sandbox --repository reports-fixture
```

Each invocation prints a unique namespace. To name a trial, pass `--namespace` with a fresh value. If your integration has a registered source binding, add `--source-system <registered-id>` to test redelivery of the same event under a new write key. The probe submits one objective, amends it, rejects conflicting keys and stale writes, and restores the original specification as a third revision. It reads all three revisions, checks replay receipts and validates the wire envelopes. A passing run prints the objective ID and revision numbers and exits 0. The three revisions remain in the disposable registry for inspection. Its RPC calls are limited to discovery and objective intake.

## 3. Installation and playbooks

### Install from an existing agent

Distribute `kiros-setup` and `kiros-work` as English entry skills. The setup skill is usable before the target repo contains Kiros. A release must package a CLI for macOS arm64 and Linux amd64, source installation instructions, a version query, checksums and runtime adapters for Codex and Claude Code. Other clients can use the protocol. Auto-installing third-party programs requires the user's installation grant. Missing binaries produce an exact prerequisite and the options still available.

The reference CLI exposes the following local administration operations in addition to the public control-plane protocol.

| Command | Input and output |
| --- | --- |
| `kiros version --json` | Print binary version, supported profile and protocol major versions, plus available adapters. |
| `kiros setup plan --json` | Inspect the current Git root, protected base if present, CI, existing instructions, scripts, manifests, filesystem capabilities and registered runtimes. Output the proposed managed paths, previous/new content hashes, provenance of each detected command, choices still needed and a plan digest. Save the candidate plan in private user state. Planning performs zero writes to the project and starts zero workers. |
| `kiros setup apply --plan <digest> --json` | Resolve the approved local plan, verify old file hashes, then stage all writes in a private directory on the same volume. Write a transaction journal, install each file atomically and mark applied. A second call reconciles remaining files after interruption. If a target has a third hash, retain it and return a conflict with its path. |
| `kiros doctor --json` | Return per-capability records with ID, status, reason, owning source and next action. Status is `ready`, `missing`, `blocked` or `untested`. Passive checks are default. `--exercise <capability>` runs an authorized isolated fixture and retains its result. |
| `kiros setup remove --json` | Show the proposed removal of generated files and registrations. An explicit `--apply` removes only unchanged managed files. Report personalized files for manual retention. Historical state has an independent retention policy. |

Setup accepts noninteractive choices as `kiros setup plan --choices <path> --json`. The choices object accepts `runtimes` (array of runtime IDs), `default_runtime`, `delivery_ceiling`, `improvement_scope`, `state` (`local` or `hosted`) and, for hosted, the organization-supplied service URL, workspace ID and repository ID. It may also supply a complete proposed profile via `profile`. Interactive and unattended paths produce the same plan for the same inputs, current content and installed versions. Unknown keys fail validation. A saved plan is scoped to the invoking user, root, base, old file hashes and exact proposed bytes. Apply never accepts a plan generated for a different root. A noninteractive invocation with a required unresolved choice returns a structured list and performs zero writes.

Ask only for choices that change behavior. Present actual detected commands with their working directories and sources. Detect the CI's declared entry points first, then project instructions, package scripts and documented commands. Prefer project wrappers with explicit working directories; detection does not execute them. In a monorepo keep each package's capabilities addressable by name. A local fixture that depends on human sign-in reports the required role and next action. For an unborn Git repository show the baseline requirement and offer an explicit initial commit before dispatch. Honor existing uncommitted changes and work in a separate clean checkout.

#### What gets installed

| Location | Content and owner |
| --- | --- |
| `.kiros/profile.json` | Versioned repository declaration conforming to the [profile schema](../contracts/profile.schema.json). A [complete example](../contracts/profile.example.json) covers a reports app. |
| `.kiros/packs.lock.json` | Versioned source pins, selected modules, digests and capabilities. The pack resolver verifies the referenced files before starting work. |
| `.kiros/features/` | Optional maintained user journeys, stable selectors, fixture recipes and expected observable side effects. |
| `.agents/skills/kiros-work/SKILL.md`, `.claude/skills/kiros-work/SKILL.md` | Runtime entry points generated only for selected clients. Both call the same core. Existing files are adopted only after an explicit diff. Existing root instruction files need no rewrite. |
| User state directory | Runtime registrations, local registry, cached packs, pending setup plan and installation ledger. Use an OS-appropriate private application data directory. |
| Hosted registry | Stable logical workspace/repository binding and authenticated remote records. Personal credentials are resolved by the active provider or identity store. |

The installation ledger records the managed path, previous and installed digest, source, version and transaction status. Reconfigure performs a three-way comparison of installed baseline, user file and proposed file. Clean generated files can update automatically within the approved plan. Divergent user files produce a diff and conflict. Rerunning the same plan converges. Uninstall, export and migration preserve delivered artifacts under their configured retention.

### Profile resolution

Validate the document against the JSON Schema, then perform these semantic checks. Reject an unknown default runtime, rule checks or capability references, duplicated action grants, rules with approval counts higher than zero and no eligible roles, absolute or escaping working directories, nonportable path patterns, and unknown pack entries. Relative working directories resolve inside the allocated root, including after symlink resolution. Executable capabilities are explicit argv arrays run in the stated working directory. Interpolation of conversation text into commands is outside this contract.

The `project` slug is a display/configuration key. The registry owns the stable repository ID and, for a hosted checkout, its binding to provider identity. Moving a local checkout requires relinking the logical repository. A fork starts a separate binding by default. Configuration priority is organizational constraints, repository policy, then a narrower run grant. Compose allowed sets by intersection; combine requirements by conjunction. A user override may select any installed runtime and reduce a budget or ceiling inside the inherited bounds.

Rules match an action plus any changed path on either side of the diff, including deletions and both sides of renames. An empty path list matches all changes. Use slash-separated, case-sensitive repository-relative paths. A complete `**` component matches zero or more components, `*` and `?` match within a component. Dotfiles participate. Reject backslashes, traversal, negation, character classes and empty components in rule patterns. All matching rules apply. Union their checks. For each matching rule count distinct approving principals in one of its listed roles; one eligible principal may count for multiple rules. If `distinct_from_author` is true, the implementing principal is excluded from that rule. A disallowed action is always denied. Matching zero rules adds zero project-specific checks, while the global action gates below still apply.

For `merge`, `deploy` and `rollback`, evaluate required objective criteria plus project and organization checks. Publishing an immutable patch or a draft PR requires a retrievable candidate, provenance and an honest summary of incomplete work. Additional action-specific rules may require checks or approval before either effect. A verify-only or investigation run that answers a question can close without requesting delivery. Evaluate a release action against the actual artifact/environment policy as well as the repository policy.

Cost is an integer number of micro-US dollars for the priced work. A null cap explicitly accepts unpriced usage under the configured wall-clock, worker and attempt limits, useful for subscription terminals. Zero permits only work the provider can establish as free. A finite cap requires a pricing or reservation interface. Reserve under a transaction before child work starts, release unused reservations and charge actual usage. A runner that cannot bound spend is ineligible under a hard cap. Charge failed runs and retries to the objective. Interactive clients show `unknown` for charges the source cannot report; they never report missing data as zero. Wall-clock limits include retry time. An expired run may still reconcile an already-issued external effect.

#### Protected policy bytes

The registry returns three UTF-8 JSON inputs from `run.input`. Validate `profile`, `policy` and `lock` against their respective public schemas and hash the exact returned bytes before parsing. The protected policy is the repository-specific projection of organization restrictions prepared by the policy owner. Its source is outside the candidate checkout. A local installation with no additional constraints derives a policy from the admitted profile's allowed actions, runtimes and limits, an empty rule map and null age limits. A hosted administrator may supply a stricter projection per repository through the deployment's policy provisioning. Store the validated snapshot before admitting work. [Protected policy schema](../contracts/policy.schema.json) · [Example organization policy](../contracts/policy.example.json)

Intersect allowed actions and runtimes with the profile. Take the smaller of each numeric limit, treating a null monetary limit as unbounded. Evaluate all matching repository and policy rules. Identify them by origin and key, so identically named entries cannot replace each other. Check IDs in policy must resolve to protected check definitions for the admitted repository. An unresolved ID blocks the affected action with the policy owner as next actor. Treat evidence or approval as expired at `issued_at + max_age_seconds <= registry_now` when the corresponding maximum is finite. An earlier explicit expiry wins. A null maximum adds no age restriction. Transfers of roles, target protection and provider rights are still checked against live authority. On publication preserve the requirements of both the admitted and current policy. A conflicting protected check definition or a tightened policy that changes the approval binding requires fresh evaluation on the new subject. Clients display the authoritative result from `delivery.evaluate`.

### Pack lock and runtime binding

Each entry has a stable pack ID, immutable upstream revision, source URL or internal registry ID and content digest. An entry exports stable playbook IDs, project-relative paths and required capabilities. Imported upstream files stay byte-identical. Put runtime-specific handling, prompts and role mappings outside those files. Pack validation checks for path escapes, dangling exports, checksum mismatches and missing capabilities. The release includes the [vendored file inventory](../docs/upstream-reuse.md). Installing a profile selects reviewed exports from that inventory. Copying a provider's source tree into a distribution does not register every operation in it.

The JSON lock has `version: 2` and `packs` sorted by ID. Every pack has `id`, `source`, `revision`, `files` and `exports`. Files map relative pack-root paths to SHA-256 digests of the raw bytes, prefixed with `sha256:`. Each export maps a local name to `{path, capabilities}`; `path` must be a key in `files`. A profile value such as `pstack/bug-fix` resolves pack `pstack`, export `bug-fix`. Include all transitive files the enabled route may read in the verified file set. The digest of the lock itself covers its exact tracked bytes. A repo may pin an organization pack, add a local procedure or derive a new version while retaining upstream attribution.

Runtime adapters expose `discover`, `prepare`, `start`, `inspect`, `signal` and `close` to the local worker host. For these in-process interface names, `discover` returns version, modes and supported abilities; `prepare` takes the allocated checkout, base, isolation limits and run ID; `start` takes the prepared workspace, brief, role, bound limits and attempt identity, and returns a stable handle; `inspect` returns running, stopped or unknown plus last checkpoint; `signal` sends pause, cancel or an answer with a deduplication key; `close` releases only owned resources. Use the wire-level worker leases for process boundaries. A registry of handles must allow the supervisor to find a worker after its own restart. Human-visible panes such as Herdr are one adapter choice. Background operation and check availability are independently declared.

A pack is a source of procedures. The runtime adapter supplies the local spelling of a skill invocation, role selection and tool binding. The controller controls external effects. For example, an upstream playbook can direct an operator to push/merge; the adapter routes that step through delivery policy, binds it to the current subject and records the receipt. Runtime-specific automation described in a playbook is enabled only where the adapter can execute it and the profile grants it. A required unavailable independent reviewer leaves the stage waiting. Substitute supported local methods only when they preserve the check and authority expected by the objective.

### Routing table for the reference pack

| Intent or event | Initial procedure | Deliverable |
| --- | --- | --- |
| Unexpected observable behavior | bug-fix | Reproducer, cause, fix and regression. |
| A question or unclear failure | investigation | Findings with supporting observation and proposed next action. |
| New capability | feature | One or more vertical slices with user-visible acceptance. |
| Existing behavior with poor latency or resource use | perf-issue | Controlled comparison with preserved functional behavior. |
| Structural change | refactoring | Characterization of current behavior plus evidence after change. |
| Multiple dependent deliverables | multi-phase-plan | Dependencies on named outputs, review points and integration order. |
| Compare an improved pack or profile | eval | Pinned control and variant, agreed scoring, adverse case and adoption decision. |
| Resume, deliver or clean up | session-pickup, shipping, worktree-cleanup | Durable checkpoint and observed delivery or cleanup result. |

The owner records the chosen export and the reason. Explicit project routing wins within granted capabilities. Ambiguous intent starts as investigation or a focused question. A higher-risk route may add independent verification. Pack updates run against retained representative cases and one negative control, show changed permissions, costs and outputs, and can roll back to the prior lock. Rollback affects future work; active runs retain pinned inputs and current delivery rights are checked again at effect time.

## 4. Public protocol

**Status.** This is the normative integration specification for the proposed v2 product. It defines what two independent implementations must agree on when they share work. A terminal agent, chat bot, independent verifier, hosted worker and release dashboard use the same commands and observe the same records. The examples describe product behavior. The accompanying checker exercises the contract fixtures offline.

### Start here

The machine contract contains a method catalog under `x-methods`. For each method, it declares the full input and result schemas, required capability, write and version preconditions, and allowed error codes. Its top-level JSON Schema validates four wire shapes, a request, a success response, an error response and a feed event. The examples supply a complete request and response for every method, plus invalid inputs. Examples are independent snapshots. [Machine contract](../contracts/protocol.schema.json) · [Wire examples](../contracts/protocol-examples.json) · [Fixture checker](../contracts/protocol-check.py)

A shipping integration needs three calls to get started. The bot submits the objective, an authorized operator or automation starts a run, and the bot watches for an outcome. A callback delivery can be duplicated. A bot can restart during either call. The registry retains the accepted objective and the effect of each accepted write.

```sh
jq '.calls["objective.submit"].request' contracts/protocol-examples.json | kiros rpc
jq '.calls["run.start"].request' contracts/protocol-examples.json | kiros rpc
```

These commands show the API shape. A real integration uses the objective ID, current record version and scope returned by its registry. It replaces the fixture's IDs, digests and revision references with the values from its run. An accepted intake stops at a structured objective until a permitted actor or policy calls `run.start`.

### Transport and negotiation

The universal integration surface is JSON over a single invocation of `kiros rpc`. The process reads one UTF-8 JSON object from standard input, writes one JSON response plus a newline to standard output, and sends diagnostics to standard error. Exit 0 carries a success envelope, exit 1 carries a structured Kiros error, and exit 2 means invocation or transport failed before a structured response was available. A client handling exit 2 reconciles any outstanding write using its original key. Interactive commands use the same operations through `kiros <noun> <verb>`. The CLI resolves the configured registry and identity.

A hosted registry accepts the same UTF-8 request and response at `POST /v2/rpc`, using JSON and a deployment-issued credential over TLS. CLI forwarding to a hosted registry preserves request and idempotency IDs. A local checkout needs a CLI and a state store. HTTP hosting, a dashboard and subscription infrastructure can be added independently. A server-first API would require a service for offline solo work. A separate SDK-only interface would force an adapter to run in the SDK's language. Implementations can generate SDKs and wrap this contract in webhooks, declarative workflows or MCP tools.

Call `contract.describe` with the configured workspace and repository IDs. These stable IDs survive changes of checkout path or repository display name. Workspace administrators bind a repository ID to a repository identity during setup. Hosted deployments provision roles and enrollment through their existing identity provider. The response advertises methods, effective capabilities, limits and profile availability. The selected profile supplies inspection and adapter settings. The public behavior of a registered adapter is determined by the contract, its granted role and the profile version.

The envelope contains `version: 2`, a caller-generated `request_id`, a `scope` with both IDs, a `method`, and typed `params`. Every write requires `idempotency_key`. The catalog marks writes that also require `expected_version`. Success echoes the version, method and request ID and carries `result`. Error returns a stable code, human message, `retryable`, and optional field, retry delay or current version. An unparseable request has null method and request ID. Interpret HTTP status alongside the envelope.

| HTTP status | Contract outcome |
| --- | --- |
| 200 | The RPC succeeded. An accepted delivery may still be executing or reconciling. |
| 400 / 413 | Invalid JSON, unsupported protocol or method, invalid fields or excessive payload. |
| 401 / 403 / 404 | The caller must authenticate, lacks the grant, or cannot address the resource in its visible scope. |
| 409 / 410 | Version conflict, failed precondition, stale subject or lost lease. An expired cursor, artifact, upload or approval requires a new read, upload or decision as applicable. |
| 429 / 503 | Capacity or service interruption. Honor the retry delay. Retain the original key on an ambiguous write. |

The error code distinguishes conditions sharing a status. For example, `approval_required` prompts a decision, `checks_pending` calls for the remaining check, and `stale_subject` calls for a fresh revision and evidence. A caller only replays a request without intervention when the outcome is ambiguous or its typed error is retryable. Each major wire version has a discoverable schema. Within v2, servers accept the fields defined by the advertised method schema and reject unknown input fields. Released request or result definitions and enums remain valid for v2. New methods may be advertised by discovery. A client encountering an unfamiliar event type advances its cursor after processing the referenced resource through a method it understands.

### The objects cross the boundary

| Object | Stable identity and revision rule |
| --- | --- |
| Objective | One ID survives amendments. Each revision freezes the intent, criteria, preservation needs, scope, source and delivery ceiling. Revision numbers increase on accepted amendments. `version` is the current aggregate version for concurrency. Reading an older revision returns its spec and the current aggregate version. |
| Run | A run selects one objective revision, base Git OID, target, mode and effective profile, policy and package lock digests. It may publish successive candidates while active. Replacing a candidate retires the eligibility of prior approvals for that run. |
| Evidence | One immutable observation for one criterion and check definition. The registry records issuer and time. A remeasurement creates another record with its own ID and optional predecessor. |
| Decision | A decision can answer a product question, approve an action or grant a named exception. The answer records who decided, why, for which subject and until when. A revoked, expired or superseded approval remains inspectable. |
| Delivery | One reserved effect for a particular action, subject and destination. Fetching the result distinguishes a pending effect, successful external receipt, failure, cancellation and open reconciliation. |
| Artifact | Immutable bytes with digest, length, media type, retention and scope. Availability is tracked separately from evidence. |
| Friction | A scoped observation linked to a run. Addressing it records an improvement objective. Confirmation requires follow-up evidence and retains the original observation. |

Every Git OID is a full 40- or 64-character lower-case hexadecimal identifier. Definition, content and configuration digests use `sha256:` plus 64 lower-case hexadecimal characters. Scope plus object ID identifies the record. An evidence subject includes the objective ID and revision, run ID, baseline OID, candidate OID and all three configuration digests. The caller can assert expected pins. The registry resolves the effective values from the authorized configuration and verifies the subject in that registry.

A terminal run carries an `outcome` with its classification, summary, artifact and evidence IDs, and outstanding acceptance criterion IDs. A trusted controller derives it from accepted work, immutable observations and current criteria. A worker can propose structured `findings` in `work.finish`. An `existing_fix` names the first verified fixed Git revision and supplies evidence for the claim. Failure, cancellation and inconclusive findings also leave readable outcomes. Finishing an investigation with an unanswered release criterion keeps that criterion visible to the next owner. A run outcome is separate from the provider receipt for a delivery.

A change may produce an empty diff. An investigation can bind its evidence to a candidate equal to its baseline and return a diagnosis, a known fix in another release, or a request for product input. A verification run passes `verify_subject` to `run.start`. It operates on those exact bytes and emits evidence against the originating subject. The registry records its verifier identity and traces the execution through its work events. Each verification execution obtains its own run ID. The service validates objective, revision and repository identity against the referenced subject.

### From intent to a delivery receipt

1. **Submit or amend.** The source adapter supplies a candidate spec, its stable source system and event ID. The registry obtains source visibility from the authenticated integration's configured source binding. An adapter for a private channel must preserve that audience throughout replies and artifact access. The registry requires distinct criterion IDs and a scoped objective. `objective.amend` uses compare-and-swap and leaves earlier revisions readable. Amendment supersedes earlier open action decisions and fences undelivered reservations for older revisions. A dispatched effect enters reconciliation. A later historical revision read or verification can add evidence to the old subject, but it cannot authorize a new effect against that superseded revision.
2. **Start.** `run.start` compares the current objective version, freezes the selected revision, pins a baseline and records an execution. A successful start increments the objective aggregate version. Historical revisions remain available for investigation and verification. A fresh delivery must address the current approved objective revision. `investigate`, `implement` and `verify` select the permitted work. A follow-on stage starts a linked child run via `parent_run_id`; both runs retain their own versions, grants, budgets and outcomes.
3. **Work.** A scheduler releases work only after its declared dependencies and policy constraints hold. The registered local launcher can drive a terminal agent. A hosted worker can use `work.claim`, `work.renew` and `work.finish`. Claims may include investigation, implementation, review, verification and delivery work. `run.candidate` conditionally publishes a candidate against the live lease. The registry verifies that it can resolve that commit within the authorized repository.
4. **Verify.** A verifier runs the named check at the bound revision and records evidence. A runner acting through its work lease includes that lease proof. An enrolled independent CI verifier uses its scoped attestation grant. The registry checks issuer, criterion, subject, configuration and artifact ownership. A text summary from an implementing worker is useful evidence when policy accepts self-report. An independent-check condition requires a separate authorized identity and check definition.
5. **Decide.** The client may ask a product question during execution. Supply the offered choices and record the selected choice on approval. For delivery or exceptions, present the exact binding, evidence, missing controls and expiry. `decision.resolve` requires the current decision version and the authority configured by policy. Rejecting a request leaves a durable answer. A new request is appropriate after the scope or subject changes.
6. **Deliver.** `delivery.request` compares the run version and reserves one effect. The policy evaluator checks the action grant, evidence, effective ceiling, live approval and actual target preconditions. A successful reservation increments the run version. The worker executes outside the registry transaction and attaches the provider receipt. `delivery.get` returns the external result. A completed run can ship while its evidence and approvals remain current. A draft PR and a merge are different actions. When the forge starts protected CI only after a PR exists, the PR action uses its own admission checks and opens a draft. The later merge action can require that protected CI result. Setups with a cyclic PR prerequisite must expose the conflict before dispatch. For a terminal client, only the observed outcome of the requested action warrants announcing that it happened.
7. **Learn.** `friction.record` links the issue and its audience. An owner submits an improvement as an ordinary objective. `friction.resolve` can record the proposed remedy as addressed and later confirm it with evidence from a subsequent run. A later recurrence can reopen it. Cross-repository summaries carry only information their audience is allowed to see.

#### Concurrency and state transitions

Each write marked CAS compares the referenced aggregate's version atomically with the state transition. The affected record advances by an integer version on each distinct update. Read the current record after a conflict. An approval regenerated against a different revision or target requires fresh authority. Read operations use the current authorized snapshot by default.

| Run state | Entry and next action |
| --- | --- |
| `queued` | `run.start` or resumed work awaits capacity or dependencies. Admitted work becomes running. |
| `running` | Live work can publish a candidate, record evidence, request a decision or finish. |
| `waiting` | The necessary next transition is waiting for a decision, dependency or external signal. Useful independent work may continue. A resolved blocker moves eligible work back to the queue. |
| `paused` | An authorized pause fences work that can write and stops new claims. A resume rechecks policy, dependencies and effect history. |
| `completed`, `failed`, `cancelled` | Execution has a final outcome. A new attempt starts a linked run. Reconciliation of effects already in flight continues under the existing delivery ID. |

An ordinary implementation flow reads `run.get` before publishing a candidate. If the run's version changed due to an unrelated event, fetch and compare the candidate and lease before retrying. The registry performs checks against the current authoritative state in the same transaction that writes the new version. Independent evidence writes and event reads use separate IDs and do not require concurrent clients to serialize on a shared version.

#### Plans, progress and spend

`run.start` accepts a permitted runtime, playbook, owner and optional narrower limits. The registry returns the selected values and effective `limits` on every `Run`. Resolution intersects profile, principal and organization limits. A finite inherited limit rejects an attempt to raise it or replace it with null. Using subscription or unpriced execution without a monetary ceiling requires both policy and dispatch to allow `cost_limit_microusd:null` explicitly. Time, attempt and concurrency limits still apply. `run.input` returns the exact stored bytes and digest for the selected run's profile, policy or lock to a caller with the appropriate read grant. The caller recomputes SHA-256 and validates the input schema. Immutable inputs refer to credential handles. Their payload and scope remain independent from credentials.

The planner uses `run.plan` with the current run version to declare bounded units, acceptance criteria, capabilities, owners and dependency IDs. An implementation supplies a single default unit for a small run. Keep admitted units stable during replans and hold their dependents until their results are available. `run.get` shows the owner, current phase, counts of running, queued, completed and blocked units, next actor, next action, budget and parent run if present. `run.progress` pages the same snapshot with per-unit owners, results, wait reasons and decision IDs. `work.history` pages all attempts including expired generations. A decision request can identify the assigned actor and blocking units. A worker finishing a blocked unit gives a wait reason and any blocking decision IDs. Resume work when it receives the applicable decision or evidence. The run is `running` while independent units can execute and `waiting` when all remaining work is blocked. A client can see one blocked unit even while its parent run reports running.

Emit `run.planned`, `run.progressed`, `work.claimed`, `work.blocked`, `work.finished`, `work.expired`, `decision.requested`, `decision.resolved`, `run.usage_updated` and `run.state_changed` for their respective transitions. A work event identifies the owning run as well as work identity. A reader hydrates the run or its unit page, while a worker holding the corresponding lease may submit progress. Write events and projection versions in the same commit. A new initial state or changed progress projection advances its version.

**Cost accounting.** Currency is integer micro-US dollars. `work.claim` reserves an enforceable upper bound for the next attempt against all applicable finite caps. The estimate includes retries authorized within that attempt. Under a hard cap, unbounded/unpriced work with no enforceable reservation remains queued and surfaces `budget_unavailable` and its recovery action. Providers with an unknown final price can run under a finite cap only when they enforce the quoted upper bound. A concurrent claim includes existing outstanding reservations when testing capacity.

The authenticated worker supplies cumulative usage from the same attempt at heartbeat and finish. `sequence` is monotonic per attempt. Identical replay returns its previous receipt. Older sequences, conflicting values or shrinking counters return `usage_conflict`. Null means unobserved, distinct from a measured zero. When basis is `unpriced`, cost is null. When basis is `bounded_estimate`, cost is provisional and the unused portion of the enforceable bound stays reserved. Transfer newly consumed amounts from the reservation to the consumed ledger atomically. Release unused amounts only after final metering or authoritative settlement. `usage.reconcile` lets the billing authority settle a historical attempt from a distinct provider receipt, including after a worker crash. A correction can replace provisional estimates with actual cost and is audited independently of worker counter monotonicity.

`consumed_microusd` is the recognized cost, `reserved_microusd` is the outstanding balance, and finite `remaining_microusd` is the maximum of zero and the cap less both amounts. Uncapped remaining capacity is null. `unpriced_attempts` counts attempts lacking established cost, so a partially known total cannot masquerade as fully metered. The UI presents both balances and unresolved attempts. A provider overrun records actual cost, produces an alert and blocks new admissions until policy permits them. Resuming, retrying or changing runtime keeps previous charges in the applicable budget.

#### Improvement queue API

`friction.list` filters visible records by cause, impact, cohort, archived status and state. `friction.archive` records who archived or restored a report and requires a reason. Archive hides a report from active queue views and preserves history. `friction.observe` records whether a run was an opportunity for a known cause using a versioned eligibility rule (cohort digest). Absence of a friction report cannot establish eligibility. The registry counts at most one opportunity per run, cause, cohort and audience. `friction.groups` accepts the observation window, scope and filters, and returns event counts, distinct affected runs, observed eligible runs, affected eligible runs, high-impact report counts and coverage. Include archived observations in historical cohorts. Emit a per-run `run.opportunity_recorded` event when a cohort observation commits.

Calculate recurrence as affected eligible runs divided by observed eligible runs for matching scopes, windows, eligibility rules and versions. Coverage is complete only if the registry can enumerate the full intended population and has observations for that population. Partial or unknown coverage and an empty denominator produce an inconclusive improvement comparison. A new high-impact report can reopen the original cause and start another improvement.

### Actions and delegated authority

Capabilities in `contract.describe` and the machine catalog apply in the selected workspace and repository. The registry resolves the principal from locally configured credentials or the authenticated hosted session, records the actor itself and enforces object-level audience rules. An integration can request a subset of its grant for a run or work claim. Repository policy, role separation, time limits and organization restrictions further constrain that set. Access to an objective never implicitly grants write access to checks, settings, artifacts, release or source systems.

The ordinary delivery ceiling proceeds through `patch`, `pull_request`, `merge`, and `deploy`. Each action has its own permission and preconditions. Rollback requires a specific, live rollback grant. A decision to escalate scope is itself auditable. A new decision may supersede an older approval. The forge or deployment environment remains the final enforcement point for any action it owns.

| Action | Required binding and observed success |
| --- | --- |
| Patch | Candidate, base, pinned configuration and registered checkout destination. Return an immutable, retrievable patch artifact ID. Store an external patch's immutable reference in that artifact if the integration uses external storage. |
| Pull request | Repository-scoped branch destination, expected target revision and tested candidate. Record the PR provider ID and link. A retry resolves the same PR identity. |
| Merge | Expected target revision, candidate, current effective policy and required evidence. Honor branch protections and compare target and candidate at the actual merge operation or use a merge queue that verifies the integration revision. Record the resulting merge revision. |
| Deploy | Environment target, immutable release digest linked to the tested candidate, current deployment ID or null for a first deployment, environment permission and unexpired approval when required. Reconcile until the provider confirms the target deployment and configured success conditions. |
| Rollback | Environment, currently deployed ID, destination release digest and separate rollback authority. A policy may preauthorize an exact incident condition, release and expiry. Record what the environment actually restored. |

**Preview the decision.** Call `delivery.evaluate` with the proposed binding and decisions. The result gives the canonical binding, eligible roles, required checks and their states, ordered reasons, run version and policy digest. Evaluation invokes the same eligibility function as a delivery request and creates zero reservations, decisions or work. The returned binding includes the authoritative evidence set. A client cannot omit a contradictory observation to turn a blocking verdict into a pass. Submit that binding and freshly read version to `delivery.request` when the action is authorized. The service repeats evaluation inside reservation and before external dispatch. A preview has no grant or validity period of its own.

**Render a review card.** Read the objective revision through `objective.get` and the selected run through `run.get`. Enumerate authorized related records with `state.list` filtered by run and resource type. Read the eligible binding's evidence, decisions and available artifact metadata, and evaluate the requested action. Join criterion IDs from the objective to the required checks and admitted evidence. A card lists the expected behavior, observed verdict, baseline classification, evidence age and issuer, replay instruction, and next actor. A missing, conflicting, stale, unavailable or redacted check keeps its actual state. Show visible obligations even when their underlying evidence is private. A denied reader receives only the information its scope permits. A successful delivery displays the action-specific observed receipt including its provider, timestamp and immutable result. A completed investigation displays its outcome and outstanding criteria. Repeating these reads should allocate zero workers.

Evidence and decision references in the binding form a stable set for the action. The service validates referenced records in scope, checks check-definition pins and recomputes policy eligibility. It compares current effective policy digest with the binding. A stricter policy takes effect immediately for future external actions. If the pinned rule set changed, create a fresh eligible run or reverify under the new pins. An artifact retention deadline can invalidate an outstanding delivery when the policy requires accessible evidence.

`delivery.cancel` and `decision.revoke` race against the point of external effect. If a durable reservation has yet to dispatch, invalidate it. If dispatch already crossed that boundary, resolve the provider outcome first. An accepted merge or deployment remains a recorded fact even when revocation arrived concurrently. Reversing it requires a newly authorized action.

### Retries, worker failures and external consistency

**Write identity.** The deduplication namespace is workspace, repository, authenticated principal, method and idempotency key. Compare the decoded parameters and expected version using typed structural equality with unordered object members. A retry may use a fresh request ID. For an identical committed command return the original result, correlated to the new request ID, before applying version preconditions again. Reusing the key with a different payload yields `key_reused`. Recheck current visibility before returning a stored receipt. If a deterministic rejection was stored, changing its preconditions requires a new key. Transient infrastructure errors leave the outcome recoverable under the first key.

**Two layers of uniqueness.** A chat event has a stable source identity, scoped to a repository and configured integration. Two permitted callers submitting the same source and content resolve to the existing objective. Conflicting content returns `source_conflict` and an authorized editor can amend the existing objective. Independently, the registry reserves one external effect for the scope, provider, action, provider target, expected target and desired transition. For a merge this includes the target ref, expected base OID and candidate OID. For a release transition it includes the environment, current deployment ID and intended release digest. A provider with PR identity based on head/base uses that stable identity. Original run, binding and decisions remain attached to the delivery. Multiple requests or integration retries racing for that transition converge on its delivery record. A known failed attempt may be retried under a fresh authorization within the same delivery history. A different run aiming at an identical transition discovers the existing authorized receipt. A changed subject or target precondition can intentionally initiate a different transition. Each caller still needs authority before receiving another run's outcome.

**Retention.** Discovery publishes a retry-key retention period. Keep accepted effect and source identities for the active lifetime of the business record, including open reconciliation. If a client lost a write response after the retry horizon, read the objective, delivery or source mapping via its authorized repository listing before submitting. If the effect cannot be uniquely established, return the case to an operator. A transport never promises exactly-once message delivery.

**Workers.** A claim response contains one job and one generation-fenced lease, or `work:null` and a polling delay. A worker renews no later than half of the granted TTL and treats the service clock as authoritative. Each new claim poll uses a new idempotency key. On an uncertain claim response, retry that claim with its original key. Completion, candidate publication and leased evidence require the original principal, lease ID, generation and valid time. Lease loss clears the worker's authority to publish. The registry may reassign recoverable work and increment the generation.

**Checkpoint before yielding work.** A worker can attach a `checkpoint` manifest to `work.renew`. Include its next sequence number, observed base, published candidate or null, completed and remaining steps, pending check IDs and finalized artifact IDs. The registry checks the live holder and generation, validates the referenced artifacts against the run and audience, and checks the reported revisions against the run's accepted state. Store the checkpoint and its attribution together with the heartbeat and any usage adjustment. An invalid checkpoint rolls back the full operation. A checkpoint sequence increases within one attempt. Repeating an identical sequence and manifest confirms the existing receipt. A smaller sequence or conflicting manifest returns `checkpoint_conflict`. Resource ACLs apply to the checkpoint text and artifacts.

The response's `checkpoint` includes the server time, run, unit, work and original generation. Emit `work.checkpointed` after the durable write. On a replacement claim, `Work.resume_checkpoint` carries the last accepted manifest for that same work and unit, even if its author never reached `work.finish`. `work.history` exposes each attempt's `latest_checkpoint` to permitted readers. A new generation starts its own sequence at one. Without a checkpoint the new worker starts from the durable objective, accepted candidate, evidence and effect history. An inaccessible or expired required artifact blocks the dependent step with a specific recovery action. Resume validates each referenced object afresh, reruns outstanding checks and reconciles any external effect in flight.

**Move an unpublished candidate.** A local author can create a self-contained Git bundle advertising `refs/kiros/candidate` and `refs/kiros/base` at their exact commit OIDs, upload it through the artifact methods, then call `run.candidate` with `locator.kind=git_bundle`, its artifact ID and digest. A configured object store may instead supply `repository_object`, its registered read binding ID and the exact Git object ID. Locators contain no user-supplied fetch URL, branch name or credential. Omit the locator when the configured repository binding can already resolve and retain the objects. The registry derives a read locator from that binding. A successful publication requires a durable, accessible source for the selected execution topology. Local-only mode can use a retained local object store; a requested remote handoff requires remote-readable bytes.

Before committing `run.candidate`, resolve the source under the authenticated repo and run, verify the artifact length and SHA-256 or approved read binding, check that the two advertised bundle refs or enrolled repository object lookups resolve to the asserted commit OIDs, and verify that the source contains the candidate plus its reachable tree and required baseline. An enrolled object binding must map to the scoped repository and actually resolve the asserted OID. Enforce the run's history/base policy. Missing or expired material returns `material_unavailable`, corrupt artifact bytes return `digest_mismatch`, and an absent or different Git object returns `object_mismatch`. A cross-scope reference receives the normal authorization/visibility error before its existence can be disclosed. Hold accepted material under the configured retention while a dependent run or delivery needs it. Renewal or replacement of storage for the same verified bytes preserves subject identity. Recording a candidate creates zero PRs, public branches, merges or deployments.

An enrolled remote verifier receives `Work.subject` and `Work.material`. Read `run.get` with the exact `inspect_subject` to hydrate historical material, including after the run publishes another candidate. The run projection continues to report its current execution. Its `material.subject` identifies the requested bytes. For a verification run, the selected material describes its original `verify_subject`. A reader lacking material access sees `restricted` without a locator; missing or retired bytes yield `unavailable`. An unrecognized or invisible subject fails the lookup. A bundle reader uses the scoped artifact API to retrieve and hash the bytes, opens a disposable clean object database, verifies both commits and checks out the declared candidate OID. An object-binding reader performs the same object checks through its enrolled read-only adapter. A failed transfer leaves verification pending and cannot generate a passing observation.

**Dispatch and recovery.** Write a durable effect reservation before contacting the external provider. The delivery worker uses the canonical delivery ID as the external idempotency or correlation key. Immediately before execution, re-read target, subject, decisions and active policy. Persist each result or ambiguous response. On recovery query the provider by correlation key or stable reference. If it confirms success, store the receipt once. An authoritative absence permits a new attempt under a still-valid authorization. An inconclusive read leaves the delivery `reconciling`. An adapter must declare its ability to reserve, compare the target, correlate and look up outcomes. Automated delivery for an action requires suitable provider semantics or a trusted serialized equivalent. Unsupported actions stay with a configured decision owner.

A success receipt includes `effect_key` equal to the canonical delivery ID, action, provider, provider receipt, observed timestamp and result reference. Patch receipts name the stored patch artifact. PR receipts name the PR and observed head. Merge receipts name the immutable resulting Git revision, which may differ from the source candidate. Deployment and rollback receipts name the observed environment deployment ID and its immutable release digest. Verify those fields against the binding and provider readback before setting `succeeded`. If the optional projection fields `provider_receipt` and `result_ref` appear on the delivery, they must equal the corresponding receipt fields. A provider URL that now points at a different revision cannot substitute for the recorded observation.

The reference service hosts the effect adapter behind the registry's dispatch gate. A delegated delivery worker can claim an existing reservation with its own narrow grant. Only the dispatch gate holds the provider credential. As its final local operation before send, the gate checks the requesting actor's live effect grant, the worker's service identity and lease, reservation state, subject and current policy together. It atomically moves the reserved delivery to `executing` or refuses it. An already stopped or revoked reservation produces zero provider sends. After this transition a concurrent stop may race an in-flight call and requires provider reconciliation. Fence the head and target at the provider operation itself. A browser's earlier `delivery.evaluate` result has no effect authority. A third-party forge can plug its compare, send and lookup implementation into this gate. A remote preparatory worker gets no reusable writer credential or right to request a fresh delivery. The host test races a cancellation before the transition and again after the provider has received the send, and checks both the provider history and its local receipt.

Receipt reconciliation distinguishes a lost HTTP acknowledgment, a provider that accepted an operation that is still in progress, and a terminal rejection. No agent or cancellation event can resolve an ambiguous provider state by synthesizing a success receipt. Provider identifiers and artifact URLs in receipts are opaque references resolved through configured adapters.

### Artifacts, snapshots and shared views

Record small evidence with `artifact.put`. Declare digest, byte length, media type and run. The server verifies the decoded content. For larger evidence, `artifact.begin` reserves a scoped staging object. The client uploads raw bytes at the returned one-operation URL, with precisely the returned headers. `artifact.complete` checks the stored content and makes the ID usable. An interrupted or expired stage can be replaced without affecting published evidence. A local implementation may use a registry-controlled local transfer adapter. All transfers obey the reported size and storage limits.

Issuers can attach an immutable artifact ID after finalization. `artifact.get` returns lifecycle metadata. `artifact.open` rechecks the caller's current access and returns a short-lived URL plus the expected digest and length. Clients discard the handle after use. The data service enforces revocation and expiry at byte access, including outstanding handles. Retention expiry removes bytes according to policy and leaves a visible expired evidence reference for authorized readers. Shared reports must apply the source audience and destination grant to every attached artifact. A content digest never grants read access across tenants.

A consumer rebuilding its view calls `state.list` to get an authorized, point-in-time index. It paginates using the returned next cursor and immutable `snapshot_cursor`, holding filters fixed. It hydrates records with the corresponding read methods, then calls `event.list` with `after` equal to the snapshot cursor. The registry retains events between the snapshot position and the consumer's first poll within the advertised retention. Hydration can return newer versions. The consumer keeps the highest visible record version. Immutable evidence starts at version one. A `work` event is a progress hint for its run and readers can hydrate the run itself.

`event.list` provides at-least-once, ordered changes within the selected scope, including a stable event ID, resource identity and version. Poll pages can be empty, return a valid next cursor and optionally wait up to the requested bound. Commit the consumer's local projection and cursor together. A cursor binds scope, principal, authorization epoch and query filters. A scope switch, expired retention or material visibility change requires rebuilding an authorized snapshot. Use `cursor_expired` for invalidated cursors and `forbidden` for lost scope access. Consumers replace obsolete projections on resnapshot, clear denied cached records and never infer global event counts from cursor strings.

### Four integrations that can ship independently

| Builder | Required calls and durable state | Recovery and product behavior |
| --- | --- | --- |
| Chat intake bot | Submit an objective using the bot installation's principal, channel visibility and stable message ID. Store the Kiros objective ID beside the source reference. Start a run only under the configured user's delegation. | A redelivered message resolves to its original objective. A substantive user edit amends the objective through CAS. Post back updates only to authorized recipients when that integration is enabled. |
| CI verifier | Read the target run and criterion, check out the pinned candidate, execute the repository-defined check, store the artifact and call `evidence.record` under the CI identity. | Delayed CI callbacks remain observations of the old candidate. Delivery eligibility uses the current candidate. An inaccessible or failed check returns its actual verdict. |
| Hosted worker pool | Obtain a grant for configured work kinds and a repository allowlist. Claim work, prepare an isolated checkout, execute the pinned playbook, renew during execution and finish with the actual outcome. | A lost lease fences stale writes. The worker can report an uncertain dispatch through reconciliation. A host replacement resumes from registry and provider evidence. |
| Team UI or migration coordinator | Build an authorized state snapshot, tail events, show blocking decisions and request scoped actions. A campaign client maintains its own campaign ID and one objective per repository with per-repo policy. | Restart from the saved cursor. When one repo blocks, keep its decision local to that repo. Continue independently eligible repos and aggregate only authorized outputs. |

### Compatibility tests

The wire fixtures are machine-checkable on Python 3.9 or later with the specified JSON Schema validator. From the repository root run the following in a disposable environment.

```sh
python3 -m venv .venv-contract
.venv-contract/bin/python -m pip install 'jsonschema[format]==4.25.1'
.venv-contract/bin/python contracts/protocol-check.py
```

The checker also runs two local recovery probes with Git and SQLite, using temporary directories. One reopens the store after a checkpoint and exercises the generation fence. The other transfers a Git bundle, removes the author checkout and verifies the commit on an independent checkout. These probes test the underlying handoff representation. Validating wire shape is the first conformance check. A provider claiming v2 support must also pass the following behavioral cases against an isolated registry, clock and fake forge. Implementations publish which action adapters and capability tests they support.

| Case | Stimulus | Required observation |
| --- | --- | --- |
| INT-01 | Two clients retry the same submitted event and lose one reply. A third sends the same event with altered content. | One objective, consistent identity, one source conflict and a recoverable receipt. |
| INT-02 | Two maintainers concurrently amend version 2. | One new revision and one version conflict. The old revision remains readable. |
| INT-03 | A worker disappears after obtaining generation 1. Generation 2 completes. The first worker returns. | Exactly one accepted completion. Candidate/evidence publication by the stale lease fails. |
| INT-04 | Approve a merge at one candidate, push another commit and replay the old request. | A previously reserved, undelivered effect is fenced. New delivery requires current evidence and authorization. |
| INT-05 | Crash after a provider accepts a merge and before receipt persistence. | Reconciliation obtains the existing merge identity. No second external merge is dispatched. |
| INT-06 | Revoke deployment approval while the provider response is pending. | The registry cancels an unstarted effect or reconciles an already dispatched one. It reports the actual provider outcome. |
| INT-07 | Resume an investigation through another agent and close it with candidate equal to base. | Both agents see the same scope, pinned revisions and final evidence. A no-change diagnosis can complete. |
| INT-08 | Two workspaces submit identical IDs and bytes. A user from one asks for the other's artifact. | Metadata, bytes and event feed remain scoped. An expired or revoked read handle cannot serve content. |
| INT-09 | Hydrate a snapshot while events arrive, repeat the last page, then expire the cursor. | No lost final update, no duplicate effect, predictable resnapshot and authorized state after a visibility change. |
| INT-10 | The provider cannot resolve a timed-out deployment by identity, and a second client retries. | The same delivery remains in reconciliation until the actual external outcome is established. |
| INT-11 | A rollback request supplies the wrong current deployment or an unapproved release digest. | The request does not reserve a valid effect. A valid grant is specific to the environment, current deployment and destination release. |
| INT-12 | Two leases race to claim an eligible unit. A paused run later resumes. | One live claim per unit, fenced stale generations and no replay of completed work. |
| INT-13 | Upload corrupt bytes, abandon a staged transfer, then complete a valid retry. | Only verified bytes become a usable artifact. Expiry and digest mismatch are distinguishable. |
| INT-14 | Change an adapter's optional feature or reject an unsupported method or major version. | Existing advertised v2 methods keep their shapes. Clients surface capability limits and can choose another registered adapter. |
| INT-15 | Confirm an improvement using unrelated evidence from before the change. | The registry leaves the improvement unconfirmed. Follow-up evidence must identify the later run and the claimed remedy. |
| INT-16 | Admit two concurrent workers whose combined reservations exceed the run cap, lose one lease, and report usage twice. | One reservation can be granted. A duplicate report adds no cost. A late invoice settles the lost attempt without restoring write authority. |
| INT-17 | A run waits for one person's decision while another unit remains runnable. | The run reports running, its unit page identifies the blocked unit and assignee, and work continues within the same budget. |
| INT-18 | Evaluate a draft PR before the forge can run its protected CI, then evaluate the merge. | Draft authorization can succeed under its own rule. Merge remains blocked. Previews allocate no effects. |
| INT-19 | Approve revision 1 then amend the objective to revision 2 before dispatch. | The old decision is superseded and a new effect against revision 1 is refused. In-flight external work reconciles. |
| INT-20 | Archive a report and calculate recurrence with several eligible runs that reported no friction. | Historic recurrence includes the archived report and uses the matching opportunity denominator. Active queue views omit it. |
| INT-21 | Accept a checkpoint, terminate the worker before finish, reassign it and replay the old generation. | The replacement receives the original checkpoint, the attempt history preserves it, and stale or mixed-scope writes cannot replace it. |
| INT-22 | Transfer a candidate bundle, remove the author machine before creating a PR, then claim verification from a second host. Repeat with a foreign scope, missing object and wrong digest. | The authorized verifier checks out the exact base/candidate and can attest it. The negative cases expose no usable bytes or accepted verification, and the forge observes zero new refs or PRs. |

The design adapts the existing Objectives launcher's small process interface, Factory's observable claim ownership and CodeAF's explicit treatment of proof waivers. Provider effects and proof submissions retain their own identities at the public boundary. [Factory claim contract](https://github.com/addyosmani/factory/blob/8af116567166a0a16588b7ab1b9934ece0b775bc/template/docs/factory/CONTRACT.md) · [CodeAF waiver tests](https://github.com/Agent-Field/CodeAF/blob/37f713576750644c7549817250744a15315402b9/internal/factory/run/proof_waive_test.go)

## 5. Runtime and delivery hosts

**Release contract for adapter authors.** An engineer can discuss a request in Claude Code, send the work to a Codex worker, close the terminal, and later inspect the patch from another client. Four independently replaceable pieces make this possible. The client captures intent. The registry owns the objective and leases. A worker runs a pinned procedure against a checkout. A delivery adapter alone holds the authority to perform a Kiros shipment. One machine can host all four. Their grants and records stay distinct.

### What an installation can promise

| Installation | Required v2 behavior | What the operator sees |
| --- | --- | --- |
| Personal terminal | Codex and Claude Code entry skills, a local registry, Git checkout and durable patch export. Release binary targets are macOS arm64 and Linux amd64. An existing interactive agent can remain the client throughout. | Which machine owns execution, which actions Kiros can control and whether closing the client interrupts the worker. A previously exported patch can be retrieved after its worktree disappears. |
| Supervised local runner | A supervisor owns an isolated worker and a reconnectable lease separately from the terminal UI. It can admit a background run only while its limits and grants can be enforced. | Closing the client leaves the run visible. Suspending the computer can expire its lease. The next supervisor checks the saved attempt before resuming eligible work. |
| Shared service | An authenticated registry and at least one separately enrolled worker, an artifact store and an identified policy owner. Clients may use different runtimes or a portal. A queued job declares the abilities it needs. | The operator can distinguish no eligible worker, a busy worker, an expired grant, a missing verifier and an ambiguous provider response. Each has an owner and a next action. |
| Reference delivery | Local patch export plus a GitHub.com adapter for a draft PR, protected CI and conditional merge on an eligible fixture repository. A release/deployment adapter can separately implement `deploy` and `rollback`. | Setup reports supported actions for this specific target. Alternative forges, runtimes, operating systems and deployment systems advertise only the capabilities they exercise. |

**Observed execution.** A user-owned terminal can read the brief, work on code, publish a candidate and supply author-reported observations. Kiros enforces ACLs and checks on every call made to its registry. An agent inheriting the user's shell, login, connectors, or writable shared Git metadata could also act outside that registry. Setup displays “personal terminal · external actions under your account” and identifies the observed boundary. Changes found in the forge are attributed to their actual actor. An unrestricted terminal cannot certify its own independent check or provide an unattended, enforced stop point. It can submit work to a separate mediated worker at any time.

**Mediated execution.** The supervisor controls the effective process tree, workspace, writable paths, network destinations, credentials, lifetime and access to Kiros. A worktree alone shares Git administration with its parent. An isolated runner uses its own Git metadata or confines all access to common metadata and other worktrees. It cannot reach the user's provider session, forge writer, control-plane store, writable pack cache or verifier identity through any enabled tool, plug-in or inherited handle. Permit only the task capabilities and destinations its grant needs. Test the actual boundary in a disposable fixture. If one of these controls is unavailable, advertise observed execution or dispatch to another worker. A hosted process and a second model invocation acquire no additional authority merely by running elsewhere.

The client and the worker can therefore have different modes. Maya may keep her regular Claude terminal with her existing tools, submit a patch-only request, then give the managed worker a strictly patch-only grant. Its owner can publish a draft through a separately authorized adapter later. The same personal shell acting as both client and implementer can record a useful patch, but the UI must describe the authority it actually exercises.

### Activating and running a playbook

1. **Resolve.** Setup verifies the release, installs the selected client entry point and saves the repository profile and pack lock. At run admission, resolve the intent kind, for example `bug`, to `pstack/bug-fix`. If `run.start` supplies a runtime, playbook or lower limits, validate that selection against the granted profile. `run.get` reports the effective runtime, playbook, limits and progress. Resolve that export to the exact file, its pack revision, its file digest and all referenced leaves and bindings. Pin the profile, policy and lock. A new clone uses its repository binding and configured package sources to retrieve exactly those inputs. Put immutable pack content outside writable candidate paths. [Setup and playbook contract](../docs/setup-and-playbooks.md)
2. **Claim.** An enrolled worker calls `work.claim` with its work kinds and capability IDs. The registry independently limits those kinds and capabilities by grant. The worker reads `run.get` and the selected `objective.get` revision. Enrollment supplies the authenticated registry scope, authorized repository locator, pack sources and trusted policy/configuration resolver. Repository inputs can be read from the pinned base. Every referenced digest must match before execution. An unavailable pin returns a blocked job with the unresolved object and its owner.
3. **Bind.** The integration ships versioned bindings alongside each supported pack revision. Hash the bindings as files in the lock, for example in an organization or Kiros-owned pack. Each binding names a source export, source file digest, supported runtime or portable operation, step or leaf reference, capability, allowed fallback and observable output. The runtime adapter checks that every required effectful step has a supported binding and that intended capabilities fit the lease. A new upstream revision requires rechecking these mappings. A runnable worker receives the exact export, bound procedure, allowed tools, objective and criteria, base, stop point, work ID and limits. It reads referenced leaves as needed. [Upstream bug-fix procedure](../vendor/pstack/skills/poteto-mode/playbooks/bug-fix.md)
4. **Execute and checkpoint.** The adapter converts provider-specific calls into the registered activities. For the bug-fix procedure, a runtime observation uses the project's fixture, an investigation assistant receives a bounded read role, the implementation publishes a candidate through `run.candidate`, and the same-surface verifier produces evidence tied to that candidate. An upstream instruction to open a PR becomes an offered `pull_request` delivery, gated by the run grant. With a patch-only grant the worker finishes with the exported patch. At a handoff, persist the completed steps, current subject, remaining checks, artifact references and last accepted lease generation. A different provider can resume from these facts.
5. **Resolve conflicts.** Effective organization and repository policy, the objective grant and the authenticated actor bound every action. Use the actual project command and working directory for a named capability. A provider-specific model alias can map to an available model in the same allowed role and budget. An optional parallel investigation may run serially if the approved binding permits it and its acceptance is unchanged. An independent check still needs a qualified independent issuer. When an upstream command would exceed authority, request the eligible next action, stop at the current grant, or report the missing capability and owner. Keep the upstream bytes intact and record the selected binding and any fallback in the run's retained execution record.

The following entries illustrate a reviewed binding for `pstack/bug-fix` at file digest `sha256:eef68686ea0128d36979c39ce88f5cd5c248eb4e58f1ca3229692b9902961170`. Step numbers refer to that pinned procedure. The bindings are authored by the pack integrator. Updating the upstream file invalidates this mapping until its owner reviews it again.

| Upstream step | Reference binding in the reports repository | Result on the objective |
| --- | --- | --- |
| 1 and 4 · reproduce and recheck | Call the profile's `journey` capability at its declared working directory on the baseline and candidate. Run the required independent check as a separate leased verifier. | Named initial failure and candidate result on the same reports-filter journey, with issuer and replay inputs. |
| 3 · delegate the implementation | Assign an `implement` unit under the selected role. Use the runtime's declared worker support and the reservation granted to that unit. An explicitly installed solo binding may execute a single-owner variant and must identify that adaptation. | Assigned unit, owner, candidate publication and actual cost where known. Any mandatory independent check remains a separate qualified unit. |
| 6 · open a PR | The delivery service evaluates `pull_request` and reserves the effect. A patch-only objective takes its approved patch exit here. | One durable patch or a draft-PR receipt for the actual action. Both retain the candidate OID. |

`doctor` distinguishes a bound route from one whose files merely exist. Its isolated exercise starts a fixture, follows one route to a patch and reports which runtime, leaves, checks and delivery adapter actually ran. A pack update affecting a claimed job applies on a new run. Revoked credentials and tighter current delivery policy take effect on outstanding work. [Installer and diagnostics](../docs/setup-and-playbooks.md) · [Wire operations and lease rules](../docs/integration-contract.md)

### Two reference terminal adapters

| Contract | Codex | Claude Code |
| --- | --- | --- |
| Interactive entry | Install `.agents/skills/kiros-work/SKILL.md` for the selected repository. Discover and exercise the skill in the user's supported Codex session. | Install `.claude/skills/kiros-work/SKILL.md` for the selected repository. Discover and exercise it in the supported Claude Code session. |
| Headless launch | One available command shape is `codex exec --json` with a brief on stdin. The supervisor sets the isolated working directory, collects process output and owns the handle. | One available command shape is `claude --print --output-format json "Read the assigned Kiros work brief."` with the brief available at the adapter-supplied path in the isolated checkout. The adapter passes the actual path as an argv element or within the fixed prompt. |
| Signal and recover | Record the adapter handle and claim generation before accepting writes. A subprocess signal or provider acknowledgment is an execution observation. A missing process leads to lease recovery from the durable checkpoint. | Keep the user's interactive session separate from the managed subprocess. A completed print invocation can be followed by a fresh invocation supplied with the durable checkpoint and current lease. |

The command forms above were checked against `codex-cli 0.174.0` and Claude Code `2.1.337` help. They illustrate provider entry points. An implementation probes its installed version and exercises its chosen mode. Structured provider stdout is progress input. An exit code of zero can signify a normal conversation exit even if the requested candidate, proof or delivery is absent. Only authenticated registry operations can establish these results. The supervisor executes an argv vector, never a shell fragment assembled from intake text. The runtime adapter interface (`discover`, `prepare`, `start`, `inspect`, `signal`, `close`) is internal to the runner. [Runner interface](../docs/setup-and-playbooks.md)

A client can lack background workers, progress streaming, native subagents or model cost reporting. A foreground client offers foreground work with an explicit disconnect consequence or hands an admitted job to an available supervisor. A non-streaming provider produces checkpoint-based status. Serial execution can satisfy genuinely optional parallelism. A finite price cap requires an enforceable upper bound and a reservation before admission. Unknown prices remain visible, and the worker is ineligible under that cap. An unavailable required capability puts that stage into a waiting or blocked condition while other eligible work may proceed.

### Shared workers, identities and rollout

| Stage | Trust and activation test |
| --- | --- |
| Local patch | Bind a stable repo identity to the local repository and user. Publish a durable patch with baseline, candidate and a content digest. One implementation can publish a content-addressed Git bundle, another can include binary changes and a replay recipe in its patch. Test application to a clean copy of its named base, including binary files and file modes. |
| Team intake | Bind an installation to the intended repo and workspace. Map the authenticated submitter or approved bot delegation to its allowed actions. Keep discussion/read access distinct from dispatch. Opening the same objective in a second authorized terminal must recover the same reference. |
| Worker enrollment | Register service identity, allowed repositories, work kinds, enforced resources, platform, runtime versions and accessible packs. The control plane checks the registered properties before serving `work.claim`. Use a fresh workspace for each claim generation. On expiry stop admissions, fence publication and clean only that attempt's resources. A restarted supervisor reconciles a previous dispatch first. |
| Evidence enrollment | Register the trusted verifier and check-definition digest. An independent verifier gets a separate environment, credential, inputs and artifact path from the implementer. Protected CI authenticates independently and attests the workflow source, actual executed revision, check definition and result. A job controlled by the candidate can exercise candidate code without controlling the trusted attestor or redefining the checked requirement. |
| Forge enrollment | A maintainer grants read access and chooses authorized write actions through the forge. A source-app installation can mint scoped, expiring installation credentials for selected repositories when needed. The delivery service holds those grants, separately from the model host. An operator can revoke a grant, rotate the identity or lower the ceiling, then exercise readiness again. Running work retains its history. [GitHub installation authentication](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app) |

The registry derives submitter, verifier and approver identity from authenticated calls. A model-generated name, a label in a transcript or a runtime role description cannot satisfy a separation-of-duties rule. Revoke a principal at the enforcing service, invalidate any unused authority and let a reconciler retain read access sufficient to determine the outcome of an already-dispatched effect. If a team adopts Kiros gradually, one repo may stay patch-only while another permits an independently checked merge. A full organization account is optional for the personal patch workflow.

### GitHub reference delivery

Consider a bug run with baseline `B`, candidate `C`, and a grant through merge into `main`. The profile requires protected CI for merge. This is the order a real integration must support.

1. **Open the draft.** Evaluate `pull_request` rules, reserve its delivery ID, read `main` and compare it with the requested base. Write the immutable candidate to an exclusively owned remote proposal branch. Persist the returned ref and OID. Open a draft for that head and the requested target using the forge's draft setting. Recover by repository identity, target, exclusively owned branch, candidate and recorded operation identity. Record the PR URL and number. If branch publication succeeds and PR creation times out, reconcile the branch and existing PR before sending another create. A collision, unexpected head, or ambiguous previous attempt needs a decision. A target that moved after draft publication is visible on the PR and invalidates eligibility for the old merge binding. If policy requires exact-base exclusivity even for draft publication, require the same target guard as for merge. [GitHub pull request API](https://docs.github.com/en/rest/pulls/pulls#create-a-pull-request)
2. **Start CI on the proposed change.** Run the required checks on draft creation/update or supply a separately authorized trusted check trigger. Setup exercises a real draft in the test repo to catch skipped draft jobs, insufficient permissions and incompatible fork settings. If a check can only run after review readiness, show that prerequisite and its owner. A grant to open a draft ends at the draft. Any later change to review readiness is a visible provider action that needs the granted workflow or a maintainer. A merge-capable installation may include the ready transition explicitly in that grant. [GitHub pull request workflow events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request)
3. **Authenticate the result.** Correlate CI installation, repository, workflow definition and run ID. Validate the actual checkout. GitHub's default pull-request checkout can be a synthetic merge commit. A candidate check must explicitly exercise `C`. An integration check may exercise a derived merge tree if its definition requires that subject and its attestation identifies that tree and the exact `B`, `C` pair. Record the expected and observed behavior, artifact IDs and provider receipt. A changed target or head requires a fresh eligible subject/decision. A similarly named check from another app or workflow has a different issuer or definition. [GitHub workflow checkout semantics](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#how-the-merge-branch-affects-your-workflow)
4. **Decide and merge.** A fresh `merge` binding includes the target, expected target revision, subject and evidence IDs. Reserve it, revalidate live policy, approvals and provider protections, then make the conditional external call. The GitHub REST merge endpoint accepts `sha` for the expected PR **head**. Exact target-base binding needs another guarantee. On an eligible organization repository the reference configuration restricts target writes to one enrolled application, applies the protections to bypass-capable roles, disables alternative writers and serializes that application's effects per target in durable storage. While holding that gate, compare `main` with `B` and the current head with `C`, then merge with expected head `C`. Hold the gate through ambiguous responses and reconciliation. The app must still satisfy the branch's normal check and review requirements. Another adapter may use provider-native conditional writes covering the same subject and target. [GitHub merge API](https://docs.github.com/en/rest/pulls/pulls#merge-a-pull-request) · [GitHub protected branch controls](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
5. **Show the achieved destination.** Query authoritative PR and branch state. Store the provider receipt and resulting commit for the bound PR. An external merge by another actor appears with its real attribution. If target writes also occur outside the gate, or the team uses a queue that may silently recompute the approved base, limit this adapter to its supported publication actions until it can prove the needed synchronized transition. A draft can remain useful with a visible owner for the final merge. A check passing, job completing, or request returning an ambiguous response never fabricates a shipment.

An enterprise destination can use the same delivery contract for a release. Its adapter must reserve a stable effect key, bind an immutable artifact and environment, compare the current deployment identity, and look up a result after a timeout. Rollback names the current deployment and previously known artifact and has its own authorization. An integration lacking a comparably guarded transition may present a manual release request and observe its outcome. [Delivery bindings and reconciliation](../docs/integration-contract.md)

### Host acceptance fixtures

Run the following against each claimed adapter or mode. Capture the effective installation configuration, actors, subject, expected and actual outcome, provider references, absence of duplicate effects and recovery trace. Use separate disposable repositories and identities. Record pass, fail or unsupported for each case. An unsupported required behavior prevents the corresponding support claim. Keep a real-provider run for both terminal entry points, the draft-triggered CI path and the authorized guarded merge in addition to deterministic fault injection.

| ID | Setup and stimulus | Observable requirement |
| --- | --- | --- |
| HOST-01 | Install in Codex and Claude Code separately. Start a bug in one, reopen it in the other, and interrupt one foreground execution. | Both show the same objective, pinned route and last completed step. A lost session cannot erase the patch or turn a stopped foreground job into a running one. |
| HOST-02 | Exercise the same proposed out-of-scope write in a disposable project through an observed personal terminal and a mediated worker. | Personal mode labels its boundary and attributes any separately observed effect correctly. The mediated worker cannot perform the external write, and the registry has zero Kiros shipment receipts for it. |
| HOST-03 | In mediated mode a check needs a different issuer. Try a second model on the implementer's credential, then run the separately enrolled verifier. | Only evidence with the independently authorized issuer, trusted definition and exact subject satisfies the check. |
| HOST-04 | Change a pack leaf, a bindings file or the effective profile after plan creation. Interrupt the installer after its first generated file. | Detect changed bytes, preserve user edits and converge on replay. A half-applied profile cannot dispatch a mixed-version route. |
| HOST-05 | Revoke generation 1 with a partial workspace edit, assign generation 2 and let generation 1 return. | No stale candidate, evidence or completion is accepted. Generation 2 sees only durable checkpoint data or an explicitly verified saved candidate. |
| HOST-06 | Propose a candidate that edits `.kiros/profile.json`, a check workflow or the pack lock to exempt itself. | Current work is judged under protected definitions and approvals. A separately accepted config change takes effect on eligible future work and cannot qualify its author's change retroactively. |
| HOST-07 | Configure required protected CI exclusively for `merge`, remove any prior CI and open a draft. Repeat with draft jobs skipped. | First path opens the draft, obtains an authenticated exact-subject result, then becomes eligible for decision. Second path names the missing check and owner. A skipped job cannot pass. |
| HOST-08 | Lose the response after publishing a branch, after opening its draft and after accepting a merge in three separate trials. | Recover the correct branch, PR and merge IDs from the provider. Preserve at most one intended effect of each kind. An unresolvable operation stays `reconciling`. |
| HOST-09 | Advance the PR head during approval, then independently advance the target immediately before merge. Register an extra permitted writer on the guarded branch. | Stale approval/target cannot authorize a merge. Discovery or the action check disables guarded merge when target exclusivity no longer holds. |
| HOST-10 | Cancel before dispatch, then in a separate run cancel just after send while withholding the provider response. | First case never issues the write. Second reconciles the original operation through success or confirmed absence. An observed success retains its receipt and any compensation needs new authority. |
| HOST-11 | Use a runtime without native fan-out, then require an independent reviewer, then apply a finite cap without a price reservation. | Optional serial fallback is recorded. Missing reviewer waits with an owner. Unbounded priced work never starts under the finite cap. |
| HOST-12 | Remove a forge grant after a draft opens and disconnect the UI. Connect another authorized client. | The draft stays discoverable. Additional external writes stop. The client displays the provider access owner and any reconciliation already in progress. |

These host fixtures complement the protocol's concurrency tests and the release-level user journeys. [Integration contract](../docs/integration-contract.md) · [User journeys](../docs/user-journeys.md)

## 6. Building an extension

A maintainer of a reporting CLI wants every automation-facing bug fix to preserve the command's JSON and its human-readable output. An external team supplies the procedure. The maintainer keeps the project's command, acceptance criteria and delivery policy. A second worker will verify the result independently. This guide takes that change through a local patch and describes the additional registration needed for a draft PR on another forge.

The fixture checks and digest checks below work from this repository today. Commands beginning with `kiros` specify the reference v2 implementation's acceptance behavior. They become runnable when that implementation is installed. No dependency on a Kiros SDK is required. [Integration protocol](../docs/integration-contract.md)

### Install an external playbook in a clean repository

The example contains [the external playbook](../examples/pack/packs/cli-contract/playbooks/cli-contract.md), [its portable step bindings](../examples/pack/packs/cli-bindings/bindings/cli-contract/cli-contract.json), [the lock](../examples/pack/packs.lock.json), [the complete repository profile](../examples/pack/profile.json) and [the failing CLI fixture](../examples/pack/fixture/report.py). The complete example uses `cli-contract/cli-contract` for the `bug` intent. An adopting repository can add both pack entries to its existing lock, sort them by ID and change only `playbooks.bug` plus the applicable check and rule in its own profile. Existing names with different contents require an explicit replacement in the configuration review.

From the Kiros specification repository, create a disposable Git repository. The import is deliberately local so this walkthrough still works offline.

```sh
spec_root=$(pwd)
demo_root=$(mktemp -d)
mkdir -p "$demo_root/.kiros/packs"
cp -R "$spec_root/examples/pack/packs/." "$demo_root/.kiros/packs/"
cp "$spec_root/examples/pack/packs.lock.json" "$demo_root/.kiros/packs.lock.json"
cp "$spec_root/examples/pack/profile.json" "$demo_root/.kiros/profile.json"
cp "$spec_root/examples/pack/fixture/"*.py "$demo_root/"
cd "$demo_root"
git init -q
git add .
git -c user.name='Kiros Fixture' -c user.email='fixture@example.invalid' commit -qm 'Fixture baseline'
python3 -B -m unittest -v test_report_contract
```

The command exits 1. `test_machine_output_has_integer_count` observes a string where the client requires an integer. `test_default_output_stays_readable` passes. These observations distinguish the seeded bug from a missing Python interpreter or malformed JSON. The profile's `cli-contract` check invokes this same suite and requires an independent producer before publishing either a patch or draft PR.

1. Run `kiros setup plan --json` in the fixture. The plan reads the checked-in declarations, binds the repository, resolves the two pack sources and shows the remaining runtime and verifier prerequisites. Review the plan and run `kiros setup apply --plan <returned-digest> --json`. A missing verifier can leave setup complete with one unavailable check. The engine names that missing grant when showing the publication boundary.
2. Enroll the verifier as described below. On a metered model supply a compatible provider that can honor the profile's finite cap. Run `kiros doctor --exercise cli-contract --json` in an authorized fixture. The result distinguishes a successfully invoked check whose assertions failed on this baseline from a driver that failed to start. Confirm that the protected definition includes the original two assertions and that the verifier can resolve the fixture's Git objects.
3. In the chosen terminal ask “Fix the machine-readable report count, preserve the text output, return a patch.” The client submits an objective and starts `implement` with ceiling `patch`. `run.get` must identify `cli-contract/cli-contract`. The expected change replaces `str(count)` with `count`. The implementer records a candidate, and the independent verifier runs the protected check on those exact bytes. The local delivery adapter exports the resulting patch and returns its artifact ID. Applying it to a clean copy of the named baseline makes both tests pass.
4. Install the same pack in another repository by copying the verified source directories and the two lock entries through its normal configuration review, then supply that project's `cli-contract` command. The source path in each entry is relative to that repository. To distribute from a package registry or Git instead, supply an immutable registry revision or full Git OID plus a source locator that resolves the pack root. Changing those pins requires updating the binding's source tuple, its digest and its containing lock. A signed or trusted registry can distribute the same bytes to many repositories.

### How a worker discovers the right procedure

`repo:<relative-directory>` resolves against the protected repository baseline selected for admission. The worker reads the pinned Git objects or a trusted immutable copy. `embedded:<id>` resolves inside the verified Kiros distribution. An installation may also register an allowed external Git or registry source resolver. In every case, fetch the exact revision and verify each raw file digest. Reject unresolvable sources, traversal, unexpected symlinks, duplicate IDs and missing files. Project changes to their own pack become proposed configuration for a subsequent run. [Lock schema](../contracts/pack-lock.schema.json) · [Setup rules](../docs/setup-and-playbooks.md)

For repo and embedded examples the content revision is reproducible. Sort the inventory by the UTF-8 bytes of the relative path. For each file concatenate the path, one tab, its lowercase raw SHA-256 hex and one LF. Take SHA-256 over all those bytes and prepend `sha256:`. This convention covers the file inventory. The separately pinned lock digest also covers exports, capabilities, locators and their exact serialized representation. Restrict these inventory paths to slash-separated UTF-8 names without control characters. External Git sources keep their commit identity as the revision and the lock still records each file SHA-256.

From the specification repository, verify the external pack's raw files and content revisions before importing them. This uses only the Python standard library.

```sh
python3 - <<'PYTHON'
import hashlib
import json
from pathlib import Path

root = Path("examples/pack")
for pack in json.loads((root / "packs.lock.json").read_bytes())["packs"]:
    directory = root / "packs" / pack["id"]
    paths = sorted(pack["files"], key=lambda name: name.encode("utf-8"))
    assert {p.relative_to(directory).as_posix() for p in directory.rglob("*") if p.is_file()} == set(paths)
    inventory = bytearray()
    for name in paths:
        digest = hashlib.sha256((directory / name).read_bytes()).hexdigest()
        assert pack["files"][name] == "sha256:" + digest, name
        inventory.extend(f"{name}\t{digest}\n".encode("utf-8"))
    assert pack["revision"] == "sha256:" + hashlib.sha256(inventory).hexdigest()
    print(pack["id"], pack["revision"])
PYTHON
```

The binding format in the examples is `kiros.route-binding.v1`. Each document has a `source` tuple with pack ID, immutable revision, exported name, path and raw file digest, a `target` runtime selector, and ordered `steps`. A step has an upstream step reference, portable operation name, required capability IDs, handler, permitted fallback and an observable result. These are execution instructions for a registered host. They create zero identity or action grants. A binding package exports its JSON as data so the host can identify it before starting the model.

For each selected route, inspect locked exports under `bindings/<source-pack>/<export>.json`. A runtime-specific binding may instead use `bindings/<source-pack>/<export>.<runtime>.json`. Confirm its complete source tuple against the route export and verify its own file digest. Prefer exactly one matching runtime-specific binding, otherwise require exactly one `portable` binding. Ambiguous winners, missing bindings or mismatched tuples block that route with the source path and reason. A pack-local procedure that uses the portable vocabulary follows the same resolution. `run.input` supplies the exact lock, profile and policy bytes to an authorized worker. The worker resolves pack contents using the registered locators.

| Binding field | Worker behavior |
| --- | --- |
| `step`, `operation`, `result` | Present steps in declared order to the assigned owner and retain a checkpoint with the source step, result or blocker. A sample's operation names describe the typed work that its binding expects. |
| `handler: project.check` | Resolve the named check through the profile's `checks` and `capabilities`, execute the declared argv in its registered working directory and retain the actual result. For the CLI example the single check is `cli-contract`. A generic route takes its check IDs from the scoped criteria/work assignment. If it cannot identify the required check, stop for resolution. |
| `handler: runtime` | Assign or execute the named unit in the admitted workspace and budget. Model and terminal choices live in the registered runtime adapter. |
| `handler: verifier` | Execute the check through a worker or attestor that satisfies its producer class. A required independent origin remains mandatory. |
| `handler: controller` | Ask the authorized controller to evaluate, reserve and reconcile the requested destination. A worker cannot grant itself that effect. |
| `fallback` | `block` preserves the missing obligation. `serial` permits a serialized execution of the same role duties within budget and makes the substitution visible. `authorized-stop` returns the actually requested and permitted destination or the owner of the unfinished decision. A fallback never expands a grant or changes an acceptance criterion. |

The [primary example lock](../contracts/pack-lock.example.json) contains an actual first-party binding for [`pstack/bug-fix`](../examples/bindings/kiros-bindings/bindings/pstack/bug-fix.json) against upstream commit `ab87fbc2134ca71833bfb23e44ac4cb398960053`. It binds all six steps, including the final delivery instruction. Its other exported pstack routes supply intact procedures and transitive leaves. Their qualified mediated execution needs separately pinned bindings for each enabled route. A host whose maintainer has only installed the included example bindings must report the affected routes as missing during `doctor`. [Upstream inventory](../docs/upstream-reuse.md) · [Runtime behavior and fallback](../docs/host-conformance.md)

### Enroll an implementation

A pack is repository configuration. A worker, verifier or forge adapter is a trusted executable installed by a host operator. Registration has two parts. The local supervisor identifies the executable and where to run it. The registry administrator or hosted identity service grants its principal particular work kinds, repositories, targets, checks and RPC capabilities. Each job receives the intersection. Copying a registration document into a project grants nothing.

The proposed reference local administration interface accepts `kiros adapter plan --registration <file> --json`, then `kiros adapter apply --plan <digest> --json`. The same commands can connect an already-authorized local executable to a hosted registry. `plan` is read-only. It resolves the executable path and SHA-256, canonical scope and requested bindings, consults existing enrollment, shows differences and reports unresolved grants. `apply` verifies the old installed digest and proposed bytes, writes an operator-owned registration and returns the adapter ID, revision, effective scope, capabilities, readiness and missing grant owner. Reapplying converges. `kiros adapter remove --id <id> --json` previews removal and `--apply` disables future admissions, fences active leases and preserves recorded receipts and any pending provider reconciliation. These are local administration commands. Public RPC remains unchanged.

A local registration document uses this input shape. The following example describes a verifier binary supplied by the adopting team. Replace the illustrative executable path, digest, scope and identity references with the actual installation. `registry_identity_ref` and `provider_identity_ref` name administrator-provisioned identities. No credential value belongs in this document.

```json
{
  "version": 2,
  "id": "reports-verifier",
  "role": "verifier",
  "argv": ["/opt/reports/bin/kiros-worker", "verify"],
  "executable_sha256": "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "scope": {"workspace_id": "demo", "repository_id": "reports"},
  "registry_identity_ref": "local:reports-verifier",
  "kinds": ["verify"],
  "abilities": ["workspace.read", "check.run"],
  "checks": ["cli-contract"],
  "producer": "independent"
}
```

| Registration input | Meaning and validation |
| --- | --- |
| Common | Require `version`, stable `id`, `role`, absolute executable `argv`, `executable_sha256`, `scope`, `registry_identity_ref`, allowed work `kinds` and claimed execution `abilities`. `role` is `runtime`, `verifier` or `delivery`. Reject unknown fields and an argv executable whose resolved bytes differ. Trust the executable's installed dependencies under the host's normal release controls. Use one registration per scope, or expand an administrator-approved repository list to separate bindings. |
| Runtime | Require `runtime_id`, `execution_mode` (`observed` or `mediated`) and supported `kinds` drawn from `investigate`, `implement`, `review`. An optional provider account reference supplies model access. Enforcing a hard stop point on the implementing worker requires mediated isolation. Add the enabled runtime ID to `profile.runtimes` through normal project review and optionally select it as `default_runtime`. Other runtimes stay available for the same objective. |
| Verifier | Require `checks`, producer class and `kinds: ["verify"]` for a polling verifier. The issuer enrollment resolves each named check to an allowed immutable definition and permitted environment. The registry validates the separation claimed by `independent` or `protected_ci`. A trusted CI callback can use a verifier identity and direct attestation configured with the hosted service and omit local process registration entirely. |
| Delivery | Require `provider`, `actions`, `targets`, `provider_identity_ref` and `kinds: ["deliver"]`. Each target uses the protocol's kind/ID pair and the registry's stable repository/forge mapping. Actions describe exercised provider guarantees. A draft-only adapter can advertise `pull_request` for `{"kind":"branch","id":"main"}`. Multiple eligible registrations for the same action and target require an explicit administrator-selected provider. An ambiguous route cannot issue a write. |

The supervisor starts the admitted executable as an argv vector with an operator-controlled environment. It supplies a private read-only JSON context file through `KIROS_ADAPTER_CONTEXT`. The v2 local context contains `version`, `adapter_id`, `scope`, `transport` (`local-cli` or `https-rpc`), `endpoint`, `registry_identity_ref` and the approved `repository_locator`. `endpoint` is the installed CLI path for local transport or the configured `/v2/rpc` URL for hosted transport. The local adapter invokes that CLI with `rpc` under its enrolled OS identity or scoped local broker. A hosted adapter resolves its own service-issued credential through its identity provider and authenticates over TLS. Runtime and forge provider credentials are separately provisioned to their respective processes. An implementation unable to isolate the verifying credential from the implementing process cannot claim independent provenance. [Provider and runner guarantees](../docs/host-conformance.md)

The registry's enrollment may be provisioned by a hosted admin UI, infrastructure configuration or the existing identity provider. The service must return an authenticated principal ID, scope, granted methods/capabilities, admitted kinds or check definitions, expiry/revocation owner and readiness. Role declarations in the example are claims for the administrator to confirm. `contract.describe` returns the current effective wire capabilities for each identity. Policy, not the registration file, is the source of the granted values.

### Attach a worker, verifier and forge to one objective

| Component | Calls made by the implementation | Acceptance observation |
| --- | --- | --- |
| Third-party worker | Authenticate, call `contract.describe`, then `work.claim` with its approved `kinds` and execution abilities. Use `run.get`, `objective.get` and `run.input` for the pinned brief. Prepare the checkout, renew with `work.renew`, register its candidate with `run.candidate`, then `work.finish` with the lease, outcome, summary and usage. If it owns planning, use `run.plan` within the additional grant. | Its runtime appears on the admitted run. Restarting a worker recovers the checkpoint. A stale generation cannot publish a candidate. A request to claim another repository or another role is denied or returns no eligible work as applicable. |
| External verifier | Claim `verify`, read its bound subject and check assignment, independently fetch the exact commit, run the protected check and upload its output with `artifact.put` or the staged artifact sequence. Call `evidence.record` with the exact subject, claim lease, check definition digest, expected/observed data and artifact IDs. Finish with its own lease and usage. A separately enrolled CI attestor can call `evidence.record` without a worker lease under its direct attestation grant. | The original red evidence and candidate green evidence remain distinguishable. Self-reporting the same green assertion through the implementation identity never fills the independent slot. Replacing the candidate makes the older result ineligible. |
| External forge | A permitted caller uses `delivery.evaluate` and `delivery.request` for the chosen binding. The registered delivery worker claims `deliver`, reads `delivery.get` using the assigned ID and resolves a remote operation by that canonical effect key. At send time the trusted delivery broker must recheck the original reservation, current policy and approvals under the provider guard. The worker uses the approved operation identity for the write, then reads the result. The requestor’s delegation is retained on the reservation. Return `work.finish` with `receipt` and usage. A timeout uses the unknown outcome and reconciliation path in the wire contract. | Point the fixture at a disposable target and open a draft. The receipt binds action, destination effect ID, observed head, provider result and observation time. Lose the response after the forge creates the PR. A second client surfaces that same PR. An adapter that cannot distinguish absence from a delayed write leaves the effect reconciling. |

`work.claim` needs the `work.claim` RPC capability. Renewal and finish need `work.execute`. The corresponding grants for reading inputs, publishing a candidate, attaching proof and inspecting delivery are `run.input`, `run.candidate`, the pair `artifact.write` and `evidence.write`, and `delivery.read`, respectively. Common reads use `contract.read`, `objective.read` and `run.read` where needed. A delivery worker can fulfill a previously authorized reservation without owning `delivery.request`. Use the versioned schema for exact fields, CAS requirements and action-specific receipts. [Wire fixtures](../contracts/protocol-examples.json) · [Machine contract](../contracts/protocol.schema.json)

### Pass the extension acceptance check

A release tester installs the sample pack in two fresh clones and independently runs the following cases. Record driver/worker version, scope, actual grants, lock/profile/policy digests, candidate OID and resulting artifact or provider receipt.

| Exercise | Required result |
| --- | --- |
| Repeat setup and dispatch the CLI fix to a third-party runtime. | Zero duplicated setup writes. The selected run resolves the same portable steps in both clones. Baseline fails the type assertion, candidate passes both checks and a clean clone can apply the delivered patch. |
| Alter one locked playbook byte. Then restore it and introduce a second matching binding of equal priority. | The first attempt reports the offending digest. The second reports the competing pack/export IDs. Neither launches a worker. |
| Withhold the independent enrollment, then add it without changing the objective. | Implementation can prepare its candidate. The pending check names its owner. Only the newly authenticated verifier's exact-subject evidence makes the delivery eligible. |
| Install two forge adapters for the same action without selecting a provider. Then select one explicitly and lose its post-create acknowledgment. | Ambiguous installation performs zero writes. With a selected provider the original effect reconciles to exactly one observable draft PR. Existing candidates and evidence stay attached. |
| Revoke the adapter, rotate its executable, and try the old local plan. | Registration detects changed bytes, stale leases cannot publish and the old image cannot re-enroll itself. An already-submitted remote effect remains available for reconciliation. |

The local fixture's two tests demonstrate a behavioral change. Full adapter conformance also requires a working v2 registry, real authenticated identities and the provider fault cases above. [Host acceptance matrix](../docs/host-conformance.md) · [Release acceptance catalog](../docs/acceptance.md)

## 7. Implementation and migration

### Boundaries and implementation order

Build a local control plane, the hosted equivalent and an English skill distribution against a shared schema and fixture corpus. Use the same domain reducer for both deployments. The reference design uses SQLite for a single-host registry and PostgreSQL transactions plus an artifact store for multi-host service operation. SQLite can back the hosted contract on a single authoritative host during development. A production multi-replica backend must meet the same atomicity and recovery criteria. The transport, conformance corpus and resulting user behavior are public. Storage engine and application language are private implementation choices.

| Increment | Entry condition and implementation | Exit condition |
| --- | --- | --- |
| A · Core | Implement wire validation, scope, authorization, idempotency, append/event projections, immutable revisions and local RPC. Add exported schema and errors. | Two independent terminals address the same logical repository. Duplicate requests return the original result. Cross-scope reads and writes are refused. |
| B · Setup | Implement plan, apply journal, doctor, profile/lock resolution and agent registration. Bind Codex and Claude Code and a provider-independent test runner. | Repeat install, conflicting edits, missing runtime, external dependency and clean-clone tests pass. |
| C · Execution | Implement admissions, scoped leases, worktrees, checkpoints, controlled child work, budgets and recovery. Implement discovery and routing with pinned packs. | Restart at each recorded boundary, test two concurrent workers, and reproduce the same task after a client disconnect. |
| D · Evidence and policy | Bind artifacts and attestations to an immutable subject. Implement reference classification and eligibility, role checks and inspection in the CLI. | Stale, unverified, independently verified and waived cases have distinct outcomes. A before/after test verifies the expected cause. |
| E · Shipment | Ship local patches, a reference GitHub PR/merge adapter, and a release adapter interface with a conforming controlled environment. Implement provider reconciliation. | Two clients can independently submit and observe a shipment; concurrent requests and lost acknowledgements produce a single external effect. |
| F · Shared operation | Add authenticated hosted RPC, runner enrollment, shared artifacts, retention, role mapping, tenant isolation, export/restore and event resync. | The same client fixtures pass locally and through HTTP, including a restricted campaign observer. |
| G · Improvement and SDK | Add friction grouping, promotion/evaluation, pack change review and external-consumer examples. Publish English schemas, fixtures and integration documentation. | A new verifier or intake client can be implemented from public contracts and pass the suite. Outcome and cost metrics can be reconstructed from exported data. |

A–G constitute the v2 release. Teams can develop in parallel after agreeing on the versioned contracts. Pair one core engineer with a UI/CLI owner on the terminal to wire round trip, and a verification owner with a partner maintainer on the first realistic evidence fixture. An enterprise integrator owns the provider and tenancy tests. Successful basic execution on one machine covers only part of release acceptance. Before public distribution, the project owner selects the license for original Kiros contributions and includes the notices for the pinned upstream works. The current source inventory records each upstream license.

### Transaction model and storage

[store.sql](../contracts/store.sql) is a runnable reference layout for local control-plane storage. It includes a scoped resource projection, immutable objective revisions, ordered events, deduplication receipts, leases, immutable inputs and an outbox of delivery effects. Opaque extension metadata can live in resource documents. Additional operational indexes, artifact storage, access mappings and telemetry are implementation-specific.

For each mutation, validate the wire envelope and authenticate the caller. Resolve its membership and scoped authority. In a write transaction, look up the caller's operation key and request digest, return a previously committed semantic result for an equivalent retry, check the declared resource version, evaluate the transition and reserve capacity. Insert immutable records, update projections and append scoped events with monotonically allocated sequences. Persist the response payload and required external work in that same transaction. Commit before calling any provider. A retry gets the appropriate transport correlation ID even when its semantic receipt already exists. The wire contract defines comparison fields and retry errors.

Use a separate transaction for a provider observation. On callback or poll, verify the provider identity and bind its observation to the exact effect. Advance the delivery and append its receipt under compare-and-set. If the external effect has ambiguous status, reconcile against a durable provider key and exact target. Retry an effect only when the adapter can prove absence or guarantees idempotent application. If a provider cannot offer either, leave the outcome reconciling and show a decision to an operator. Expiry of an internal lease cannot undo an external merge.

Snapshots and exports carry the protocol major, scope, captured event positions, record versions, immutable policy/pack/evidence references and content digests. Audit receipts survive artifact expiry. Restore verifies digests, imported scope mapping and event continuity before enabling workers. Default to a paused controller on restore; reconcile previously issuing effects before resuming execution. Paginated consumers need a consistent snapshot plus cursor as described by the integration contract. New implementations may change private indexes without changing public record IDs.

### Scheduling and stage coordination

The reference scheduler is event-driven. Embedded local work can tick after a durable mutation and on an explicit client wake-up. A local background supervisor must keep unattended work moving after the submitting terminal exits. Hosted operation has one or more active schedulers using transactional claims. Both schedule in the following order.

1. Process stop/revoke requests, expired leases and unknown provider effects. Reclaim candidate-producing work only after inspecting its last checkpoint and fencing the old attempt.
2. Select runnable objectives by repository and eligible time. Order equal-priority work FIFO. Round-robin across active repositories within a workspace. Reject dependency cycles before admission and cap workspace capacity. A blocked objective releases worker slots and retains its state.
3. Grant an eligible package of work to one compatible worker. Record the workspace, capability set, lease epoch, expiry and resource budget before returning it. Reconcile or reject late finishes and heartbeats against the current epoch. Detect pre-existing isolated workspaces by objective/run/attempt identity.
4. The owner chooses a route, emits progress and may add internal units. Each internal unit records a stable ID, required predecessors, assigned role, commands/capabilities, checkable result and outcome. A declared concurrent branch has a separate checkout when it modifies files. The parent integrates by explicit revision and reruns obligations on the integrated candidate.
5. The final execution result identifies what happened and outstanding checks. An implementation owner can finish its work before a release request. A delivery worker can consume a completed run's eligible subject, limited by rights, fresh evidence, target and bound decisions.
6. Close owned resources after artifact upload/verification and durable checkpoints. Garbage collection uses ownership tags, TTLs and active leases. Keep the candidate recoverable until delivery resolution or the configured retention/abandonment decision.

| Run state | Entry event or condition | Allowed progression |
| --- | --- | --- |
| queued | Accepted run with immutable pins and base. | Claim and start, pause or cancel. |
| running | An eligible worker holds executable work. | Record observations or candidate, wait on a dependency/decision, pause, complete, fail or cancel. |
| waiting | All remaining units require an external condition. | When resolved, queue eligible work; pause, cancel or fail if the required result is impossible. |
| paused | User pauses or policy/budget requires a stop. | Resume rechecks remaining budget, current grants and recoverability; queue eligible work or wait on outstanding prerequisites. |
| completed | Execution has a durable outcome, including a legitimate no-change finding. | Read it, request eligible delivery, or start a related run with a new ID. |
| failed / cancelled | Failed execution or accepted cancellation. | Read the cause and checkpoint; deliberate resubmission uses a related run and a fresh key. |

An outstanding provider effect owns its own delivery lifecycle. Losing the writer does not make the delivery failed. Cancellation fences fresh effects even while the system observes an existing one. Completing execution while an eligible external action remains pending appears as two distinct status lines in all clients.

### Choosing the subject

For code changes, retain the exact baseline object ID, candidate object ID, repository binding, objective revision, runtime and configuration pins. If no code changes are needed use the verified base as the candidate. A detached verifier may run independently, writing an attestation about the original implementation subject. Its own lease, identity, configuration and environment remain attributable. Treat an unpublished local commit as unavailable to a remote verifier until the authorized adapter transfers or exposes it. For a release, bind the built artifact digest to the source revision, target environment and previous deployment identity. A green check on a source branch is insufficient to identify a deployed binary.

When the target branch changes, evaluate the *integration result*. Use a provider mechanism that fences the approved base as described in the host contract. On a changed base, materialize and test the new integration subject before seeking fresh decisions. New subject-specific approvals follow the binding rules. A target that moved between review and publication causes a refused provider precondition or reconciliation; this is a normal branch of the workflow. For GitHub record the PR URL/number, target branch, head/base observations and actual merge SHA when available. Use CI against a submitted draft PR where protected CI starts only after the PR exists.

### The delivery evaluator

The evaluator returns eligibility plus ordered, machine-readable reasons and affected IDs. Re-evaluate immediately before claiming an external effect. The query consumes a frozen subject, current effective policy, caller rights, observed target, changed paths, immutable evidence and live decisions. No third-party model participates in the final allow/deny comparison.

1. Resolve repository membership, requested action and resource scope. Require a live actor grant and a provider capability for the action. Validate the dispatch ceiling and exact target. Recheck authority under current organization rules. Apply the stricter combination of rules admitted at dispatch and at publication. A tightened rule may require a new pinned run or a fresh bound decision.
2. Require the current eligible objective revision, run subject, candidate and intended target. A later scope revision supersedes prior delivery eligibility. Reject a policy or head mismatch; show the stale component. For an environment verify its current deployment identity and release digest. Rollback has an explicit, target-specific grant.
3. Resolve baseline and candidate file inventory. If their diff cannot be determined, block path-dependent effects until it is known. Evaluate matching rules as specified in the profile. For merge, deploy or rollback, include all required criteria of the selected objective revision. Resolve each named check to an immutable definition digest. A check may cover multiple criteria via distinct check observations.
4. Resolve all authoritative observations for the subject. Require an admissible producer, the expected definition, accessible required artifacts, a compatible environment and the same scope. For a given producer, subject, criterion and definition, an observation supersedes only an explicitly linked, authorized prior observation. Conflicting active verdicts from required producers block until reconciled by rerun or explicit authorized exception. The client cannot cherry-pick only the favorable IDs. Store the complete accepted evidence set in the action binding.
5. A verdict of pass meets its criterion. A failing regression, new unresolved failure, removed required coverage, unavailable or inconclusive result blocks its obligation. Known baseline debt may satisfy a narrowly defined preservation criterion when the *comparison check* itself passes with the named debt recorded and no new regression. A test failure keeps its observed failure verdict. An authorized exception can cover an explicitly waivable check and applies only to its bound subject, target and lifetime. Required user outcomes that the effective policy treats as unwaivable stay blocking.
6. Evaluate actor separation, roles, count of distinct approvers, expiry, revocation and any protected provider checks. One decision binds one action and target. Confirm every external precondition and reserve a semantic effect identity in the transaction. A successful response to delivery.request means the work has a receipt. Report success only when the destination confirms the effect.

On denial, display the smallest set of actionable reasons with the responsible party and recovery operation. An unreadable protected artifact can be checked by an authorized verifier whose permitted attestation is visible. Redact private evidence details for unauthorized clients.

### Reference to existing work and migration

Reuse Objectives' durable objective ID, append-only event reasoning, dependency-aware admission, decision inbox and cause grouping. Introduce revision-addressed criteria, worker leases, evidence with issuer identity, independent delivery state, logical repository bindings and scoped sharing. Replace workstation-specific kickoff paths and global writable developer permissions with explicit runtime bindings and approved scoped capabilities.

Provide a read-only import of a selected Objectives journal as one optional migration operation. Resolve its checkout to a confirmed logical repository. Map intent and done-when to a legacy objective revision; map units/decisions to historical events; preserve timestamps, source IDs, external links and runtime labels. Derive a stable import key from source registry, objective ID and event identity. Import previously textual evidence as historical observations with unknown provenance. A historical completed task remains visible as a historical outcome. A fresh delivery request requires current identity, revisions, checks and policy. Stage import to a temporary registry, show counts and conflicts, then apply transactionally. Support an export/re-import round trip without contacting a forge.

The inspected Objectives checkout was `1d749c7d8487bb1ab4c254257117dae6bd593878`. Inside that project, `objectives/store.py` persists per-objective JSONL under a file lock, `model.py` folds events and checks dependencies, `tick.py` schedules eligible owners, and `stamp.py` records runtime and capability versions. `improve.py` associates reports and escalations with causes and archives. Herdr's objective panel gives the operator a decision inbox and access to a worker's terminal. Kiros keeps these user actions and exposes each through a stable registry identity. Losing a pane or changing workstations must leave the objective and its permissions recoverable.

| Legacy journal input | Import rule |
| --- | --- |
| `submitted` with `intent`, `done_when`, optional `repo` and `runtime` | Use the supplied mapping for repository identity. Preserve original text and source time. An absent outcome or criterion flags the objective for shaping before new dispatch. Retain an absent runtime as unknown or explicitly mark the legacy Claude default as inferred. |
| `planned`, `unit.started`, `unit.done` | Preserve unit IDs, dependencies, expected outcomes and the text evidence attached to completed units. A replan updates the historical view while preserving prior events. |
| `escalated`, `decided`, `result.recorded` | Match an answer to the legacy escalation number within that objective. Preserve verification prose, remaining work and artifact links under the source audience. A statement that a PR shipped has historical provenance only. |
| `friction`, `caused`, `improve.archived`, `improve.restored` | Link `objective:fN` using the ordinal of its friction event and a numeric suffix for a legacy escalation. Import system-level archive records only for the selected, mapped entries and audience. Missing cohort data yields unknown historical coverage. |
| Launch and pause/resume events, unknown events and incomplete lines | Retain source record identity and timestamp, tag unrecognized records as opaque history, and report malformed lines with their offsets. Never replay a launch, a message or an approval while importing. |

Use the journal-relative objective ID plus event key when present, or its stable line offset when absent, scoped under the chosen source-registry ID. Compare a stored payload digest for every repeated identity. A changed record produces a visible conflict. The acceptance fixture contains a planned unit, textual evidence, a friction and a completed result. Reimport twice, then change one record with the same key. Require one historical objective, one reported conflict, no live grants and zero provider calls. [Synthetic journal fixture](../contracts/objectives-import.jsonl)

### Decisions after challenge

| Design question | v2 decision | Falsification or tradeoff |
| --- | --- | --- |
| A question creates a task whenever a model detects intent? | Explicit work requests or configured intake rules dispatch. Discussion can produce a draft. | A clarification in Slack must result in zero workers and zero spend. |
| One workflow engine or reusable components? | One contract, a local reference engine, replaceable runners and verifier/delivery integrations. | An independent client must complete a useful action with JSON alone. |
| Apply a whole GitHub factory template on install? | Detect existing tooling first and reuse the relevant gates/modules. | Existing project files survive reinstall; hosted and non-GitHub projects retain local/qualified capabilities. |
| Freeze Objectives as the public interface? | Reuse its lifecycle and improvements, introduce immutable subjects, explicit authority and portable state. | A migrated local note cannot approve a remote merge. |
| Test-green versus a repo already red? | Establish a baseline with named inventory, separately flag added failures, removed checks and known debt. | An unchanged baseline failure does not hide a new regression. |
| Let agents call the provider independently? | Use a delivery adapter with conditional effects, observed receipts and declared assurance. | A worker without provider authority cannot create a forge effect through its Kiros role. |
| Ship all playbooks as enabled operations? | Preserve original files. Each profile registers the routes and capabilities it supports. | A local user can complete work with one agent while a required independent verifier remains enforced. |
| Auto-promote local learning? | Promote scoped improvements after a measured evaluation and an explicit adoption decision. | A personal workaround stays personal until accepted by the owning scope. |

### Operating the release

Track throughput and failure modes by workspace, repository, class of task and policy version. Count accepted deliveries over eligible engineer-weeks. Include abandoned or manually completed work in attempt and cost totals. Record active human minutes only with an explicit signal or a stated sampling method. Distinguish wall time waiting for a decision from active reviewer time. Compare cohorts with similar task mix and record sample size. Keep score of new regressions, reopenings, rolled-back releases, false blocks and escaped defects. A successful run and an accepted improvement each need their own outcome measure.

To ship v2, run the [journeys](../docs/user-journeys.md), [host tests](../docs/host-conformance.md), [integration conformance](../docs/integration-contract.md) and [failure matrix](../docs/acceptance.md) against both local and hosted implementations where applicable. Publish compatibility by runtime, provider, feature and release version. A missing capability appears as unsupported with a concrete behavior. A release must have a documented update/rollback path for profiles, packs and persisted state, and attribution for every upstream file.

## 8. Release acceptance

A release candidate must exercise the complete local product and the supported hosted deployment. A JSON sample that passes a schema check establishes structural validity. Direct observation of the effect in the destination establishes shipment. Run the journey cases J01–J16 as user-level acceptance and the cases below as contract and integration tests. [User journeys](../docs/user-journeys.md) · [Wire protocol](../docs/integration-contract.md) · [Host conformance](../docs/host-conformance.md)

### Reusable test environment

Supply an isolated Git repository with a small reports API or CLI, deterministic seed data and a saved filtered link. Include four visible reports, two matching the saved filter, one report a restricted role must never see, one unrelated named failing check and one formerly green sentinel. The fixture accepts a patch that repairs clearing a filter and a variant that fixes the filter while breaking permissions. A separate controlled environment exposes a release receipt plus a health check. Include a second, independent repository with a different build tool.

Use two workspace principals, a worker, an independent verifier, a protected CI producer, a restricted reader and a release operator. Bind real test identities to roles. The reference local provider may implement these as isolated test processes; a hosted conformance run must use distinct authenticated principals. Supply a controllable clock, a fake provider with an effect ledger and failure injection at each persistence/effect boundary, and a forge integration environment with protected branches. The fake provider must support delayed visibility, duplicate callbacks, a moved target, accepted writes with lost acknowledgements and definitive absence replies.

Each test records its inputs, expected business outcome, observed API records, event position, effect count, external identity when applicable and teardown observation. Retain the report under an isolated conformance workspace. A passing run leaves every unrelated resource intact.

### Behavior matrix

| ID | Set up and trigger | Required observable result |
| --- | --- | --- |
| A01 | Two fresh machines install into independent clones with the same profile and pin. One uses Claude Code and one Codex. | Equivalent rules, playbook bytes, named checks and repository binding after registration. Differences in local prerequisites appear as per-capability readiness. |
| A02 | Run setup twice, then edit a managed entry before applying the next plan. Crash halfway through writing a later plan. | No duplicate entry, conflict for the changed path, recoverable journal, completion on retry with no lost personal edits. |
| A03 | Present a support question, an ambiguous request and an authorized work message to the bot. Redeliver all three messages. | The question remains an answer. The ambiguous request has one clarification. The authorized message creates exactly one objective and one dispatch. |
| A04 | Interrupt intake after submitting the objective and again after the engine starts the run. | Separate operation receipts let the client recover one logical intake and run. A deliberate rerun uses its own key. |
| A05 | Two workers claim the same available unit; expire the winning lease and submit a late completion from it. | One active holder at a time, fresh epoch on reissue, rejected stale completion, stable event ordering. |
| A06 | Make B depend on A, mark A's unit complete while its output is absent on B's target base. Introduce A → B as another dependency. | B waits for the named available result. A cycle is rejected with a path. Unrelated work runs. |
| A07 | Exhaust capacity in one repo, block every unit in another, then admit work in a third. | Capacity and fairness rules keep work bounded and allow the eligible third repo to progress. Reservations and releases remain visible after restart. |
| A08 | Resume a task through a different authorized client after the original terminal exits. Remove one runtime capability before the lease is reclaimed. | Same objective, original grant and last checkpoint; new worker must satisfy the required capability or the run waits with a precise reason. |
| A09 | Compare the bug against baseline and candidate. Then make the baseline test fail only because its fixture cannot start. | Expected failure followed by correct behavior establishes the regression test. The startup failure is inconclusive and cannot establish the before observation. |
| A10 | Leave old debt unchanged, add a new failing test, delete a previously green test, then break the sentinel in separate runs. | Report distinct classifications. A known unrelated red cannot hide an added failure, removed coverage or new regression. |
| A11 | Worker and independent verifier report different results on the same required criterion. Send a request listing only the favorable result. | Delivery is withheld, all applicable observations are discoverable, and a rerun or permitted exception has its own lineage. |
| A12 | Change the candidate, target, acceptance revision, protected settings or release digest after approval, one at a time. | Old decision or evidence cannot authorize the new binding. Card shows what changed and which checks/actions must be renewed. |
| A13 | Alter a mandatory check or lower the merge approval threshold in the candidate profile. | Admission uses the trusted pinned policy and current protected requirements. Changing policy itself goes through the authorized policy-change route. |
| A14 | Give two different check definitions the same display name, or run the same check in the wrong environment. | Digest and environment comparison distinguish the observations. A name match alone never satisfies the obligation. |
| A15 | Ask a read-only UI whether an action is eligible, then change forge readiness before requesting the action. | The preview performs zero writes. Request evaluation observes the new state and supplies a reason or an eligible receipt. |
| A16 | Request a merge without permission, with a stale approval, or with an expired exception. Try a deployment under a merge-only grant. | Each attempt fails at its own boundary and produces zero provider writes. The operator sees the required next authority. |
| A17 | Send two successful merge requests against the same candidate and target binding. Lose the provider ACK on the first. | A single semantic effect. The delivery remains reconciling until an authoritative receipt is found; replay returns its identity. |
| A18 | Cancel after reservation, before provider send, and immediately after successful send. | No fresh sends after the fence. Already issued effects are reconciled and their actual receipts survive cancellation. |
| A19 | Interrupt the worker after creating a temporary checkout and after uploading an artifact but before emitting evidence. | Reclaim by ownership tags, reuse or dispose of unreferenced uploads, return a valid artifact after cleanup. Never delete another run's checkout. |
| A20 | Substitute a personal path for a shared artifact, revoke access, then read the result as a restricted workspace member. | Shared evidence uses retrievable scoped references. Restricted readers see authorized summaries; protected data and bearer credentials stay inaccessible. |
| A21 | Read a paginated feed during concurrent updates, reconnect using its cursor, then retry after the cursor ages out. | Stable ordered feed with documented duplicate handling. Expiry returns a snapshot recovery path; projections converge without replaying external effects. |
| A22 | Submit a campaign over multiple repos, pause after one merge, retry the triggering event and change target policy in a later repo. | Stable parent-to-child mapping, independent repo policies and results, resume only eligible work, aggregate outcome reports partial completion. |
| A23 | Deploy an artifact, fail its health criterion, revoke ordinary deployment authority and request rollback. | A separately authorized rollback binds current environment state and the previous artifact. Observe restored health and retain both receipts. |
| A24 | Three runs report missing seed data. Promote a fix locally, then to team scope under review. | Example occurrences, audience, proposed owner, separate improvement objective, evaluated versions, adoption and subsequent recurrence per eligible run can all be retrieved. |
| A25 | Compare old and candidate playbooks on equivalent tasks and an unrelated negative control. Introduce a faster variant that breaks an acceptance criterion. | Preserve retries and abandoned runs in cost totals. Reject or hold the variant; report inconclusive when samples do not distinguish performance. |
| A26 | Submit an unknown optional capability, incompatible major version and an unknown enum in a required decision field. | Capability negotiation identifies unsupported operations. Incompatible required behavior stops with a structured error. |
| A27 | Disconnect the metering provider mid-run while a hard cost cap applies. Run two children competing for the last reservation. | No unbounded new paid work. At most the reserved aggregate is admitted. Missing usage is visibly unknown, and stopped work preserves checkpoint and spent amount. |
| A28 | Expire artifact bytes during review; recover a registry snapshot with a delivery previously marked issuing. | Audit metadata persists, missing required bytes force new proof where necessary, and ambiguous effects are reconciled before new provider sends. |
| A29 | Evaluate a delete, rename into or out of a protected path, repo root file, dotfile and unknown diff. | Match policy on both names under the specified path semantics. Unknown diff cannot evade path-specific policy. |
| A30 | Run a product-only investigation and report a fix on trunk for a bug observed in an older release. | A finished investigation returns actionable findings. Release-target objectives stay visibly short of their destination until that environment is addressed. |
| A31 | Uninstall a personalized project profile, re-link a clone, then import the same historical Objectives journal twice. | User changes and historical receipts survive. Duplicate import does not duplicate records or grant authority to historical text. |
| A32 | Build a new intake client, verifier and decision UI using only the public package. Point them first at local RPC, then authenticated hosted RPC. | Same semantics across transports, explicit capability negotiation, readable unsupported results, versioned data and one observed receipt per authorized effect. |

### Shipment and adoption scorecard

For each release of the factory record accepted changes divided by engineer-weeks, median time to the authorized destination, active human time per accepted change, all-attempt cost per accepted change, and regression/reopen/rollback rates with a stated observation window. Report sample sizes, task classes and policy/runtime/pack versions. A run with missing cost is labeled unpriced. A release cohort with too little follow-up is pending. A partner team should be able to trace every numerator to an outcome and every denominator to an eligible population.

### Documents to hand to independent implementers

Give the client team the wire schema and fixtures. Give the worker team the host and playbook contracts. Give the policy team the profile schema, examples and release tests. Have them build against separate fake counterparts before connecting their implementations. Test both a local unauthenticated-by-network path under OS identity and a hosted path under explicit identity. Require read-back of the actual provider effect for the shipping tests. Version any observable divergence before adding another provider.

## 9. Upstream reuse

The source pack contains **738 original upstream files**. The tab-separated manifest records the package, full commit, upstream filename, Kiros filename, Git executable mode and SHA-256 of every file. The copies preserve the upstream directory structure and license files. The selection supplies working playbooks, local reference tools, test cases and implementation references to the v2 team. The Kiros CLI, pack loader and delivery adapters have their own acceptance criteria. [File manifest](../vendor/manifest.tsv) · [Integrity check](../vendor/verify.py) · [Implementation plan](../docs/implementation.md)

### Packages

| Package and exact revision | Copied scope | Intended Kiros use |
| --- | --- | --- |
| [pstack 0.15.51](https://github.com/cursor/plugins/tree/ab87fbc2134ca71833bfb23e44ac4cb398960053/pstack), MIT, 643 files | The entire upstream plugin at `pstack/`, including its 22 playbooks, router, worker brief, skill leaves, harness documentation, assets, scripts and tests. | Reference playbook pack. Register the selected workflow in the repository profile. The rest stays available to pack authors. |
| [Cursor team kit](https://github.com/cursor/plugins/tree/ab87fbc2134ca71833bfb23e44ac4cb398960053/cursor-team-kit), MIT, 4 files | `control-cli`, `control-ui`, `deslop` and the package license. | Companion skills called by pstack. A team can bind its own app control interface and cleanup checks. |
| [Factory](https://github.com/addyosmani/factory/tree/8af116567166a0a16588b7ab1b9934ece0b775bc), MIT, 57 files | Complete tracked tree, including the installer, `template/`, canonical and adapter skills, gates, proof script, hook, doctor, docs, CI definition and tests. | Reuse the standalone scripts with their expected directory layout. Kiros bridges their results into its evidence contract. Use the complete template independently in an appropriate target checkout. |
| [CodeAF](https://github.com/Agent-Field/CodeAF/tree/37f713576750644c7549817250744a15315402b9), Apache-2.0, 29 files | Selected Go implementations and tests from `internal/verify`, `internal/subharness` and `internal/factory/run`, plus `LICENSE` and `THIRD-PARTY-NOTICES.md`. | Source and test references for discovery, before/after classification, graph validation and identified exceptions. Build this selection in the full pinned CodeAF module. |
| [StrongDM Attractor](https://github.com/strongdm/attractor/tree/fb57a55ed97372a27ac90102f436947e29f48426), Apache-2.0, 2 files | `attractor-spec.md` and `LICENSE`. | Public behavioral specification for graph execution, checkpoints, retries, human decisions and critical steps. |
| [Bombadil](https://github.com/antithesishq/bombadil/tree/ddeef36cb00289853f3f8532e085cbc296036ae9), MIT, 3 files | `examples/cat.ts`, the upstream replay and trace-reduction guide, and `LICENCE`. | Example of a terminal property specification and the verification adapter's replay flow. The runner is installed separately. |

### How each piece connects

#### Pick and run a playbook

The pstack router maps task shapes to playbooks. `bug-fix` starts at runtime reproduction. `perf-issue` and `hillclimb` require comparable measurements. `multi-phase-plan` names dependencies and proof per unit. `session-pickup` resumes a long task. `opening-a-pr`, `babysit` and `shipping` use forge state. The original filenames, leaf references and worker briefs survive the copy. A pack wrapper binds the target runtime's tool names, role and budget, workspace driver, and delivery policy. Where the source requests a tool with no mapped capability, the wrapper returns the missing capability and the affected step. The operator can supply the capability or choose another playbook. [Router](../vendor/pstack/skills/poteto-mode/SKILL.md) · [All 22 playbooks](../vendor/pstack/skills/poteto-mode/playbooks) · [Worker brief](../vendor/pstack/skills/poteto-mode/worker.md) · [Claude mapping](../vendor/pstack/docs/harness/claude-code.md)

The local 0.15.50 installation used in discovery shared the contents of 20 of those 22 playbooks with the pinned public version. The pinned `eval.md` adds preregistered controls and order-balanced judging. The local `opening-a-pr.md` contained additional local-only delivery rules. Its installation also had a separate Codex mapping. These are explicit porting cases for Kiros. A profile that selects local patch delivery ends at that boundary, even when a playbook requests a PR. The Kiros runtime adapter maps a worker role to an available runtime and permitted capabilities. The upstream role names and model preferences remain visible in the original files. [Evaluation playbook](../vendor/pstack/skills/poteto-mode/playbooks/eval.md) · [PR playbook](../vendor/pstack/skills/poteto-mode/playbooks/opening-a-pr.md) · [Setup and playbook contracts](../docs/setup-and-playbooks.md)

Two standalone pstack mechanisms apply outside routing. The verification-skill generator directs a cold agent to start the real app, exercise one user journey, retain its evidence and clean up its own resources. Benny's source illustrates routing from support to reproduction and then a draft PR. Its connector names, sinks and budgets require explicit configuration for the target installation. [Generator](../vendor/pstack/skills/create-verification-skill/SKILL.md) · [Benny configuration](../vendor/pstack/automations/benny/templates/configuration.example.yaml) · [Companion skills](../vendor/cursor-team-kit/skills)

#### Install, claim and verify with Factory

Factory's installer previews changes and preserves existing destination files when rerun. Kiros's installer additionally needs to distinguish upstream updates from local edits and reconcile the profile. The Factory template uses GitHub labels for visibility and a unique commit pushed to a deterministic branch to arbitrate competing claims. Kiros can expose the same once-only assignment with a local lease or a hosted registry. In each mode the claim and release belong to the same objective and attempt. [Installer](../vendor/factory/install.sh) · [Claim contract](../vendor/factory/template/docs/factory/CONTRACT.md) · [Race fixture](../vendor/factory/tests/test-claim.sh)

`gates.sh` emits the gate level, failures, skips and configuration errors. `prove-test.sh` keeps the supplied tests, temporarily reverses the non-test patch against a committed base, runs the test and restores the patch. Its negative case rests on the test process returning a failure. For a Kiros regression claim, use an isolated clean checkout, also run the positive case on the candidate and identify the expected failure on the base. A missing compiler can produce the same nonzero exit as a genuine reproduction. When a helper changes the checkout, the workspace adapter owns restoration or disposal. [Gates](../vendor/factory/template/.claude/scripts/gates.sh) · [Proof helper](../vendor/factory/template/.factory/scripts/prove-test.sh) · [Proof tests](../vendor/factory/tests/test-proof.sh)

#### Classify results and validate extensions with CodeAF

The discovery function records the chosen command's source and working directory. It considers CI, `AGENTS.md`, declared scripts, documentation and ecosystem defaults in order. Kiros's setup adapter can prefill the repository profile with those candidates and run a readiness check in its declared environment. The reading and roster code tracks the identities of observed checks. A failure from a newly added test gets a different classification from a previously passing check that turns red. CodeAF also tests that an explicit human exception identifies the person and the unproven claim. [Discovery](../vendor/codeaf/internal/verify/discovery.go) · [Regression tests](../vendor/codeaf/internal/verify/regression_test.go) · [Acceptance of partial proof](../vendor/codeaf/internal/factory/run/proof_waive_test.go)

CodeAF's subharness registry describes node kinds, allowed tools and verification requirements. Its parser validates nodes, edges, reachability, limits and tests. Use these cases to challenge a Kiros pack that requests unsupported capabilities or has contradictory prerequisites. These are Go `internal` packages with CodeAF module boundaries, YAML parsing, executor and shell dependencies. The inventory intentionally ships selected source and tests as references. Reproduce package-level behavior in a full checkout at the pinned revision using its declared Go toolchain and dependencies. [Registry](../vendor/codeaf/internal/subharness/registry.go) · [Validator](../vendor/codeaf/internal/subharness/parse.go) · [Dependency checks](../vendor/codeaf/internal/subharness/derive_check_test.go) · [Upstream go.mod](https://github.com/Agent-Field/CodeAF/blob/37f713576750644c7549817250744a15315402b9/go.mod)

#### Carry public design into a new implementation

Attractor specifies graph traversal, explicit outcomes, checkpoints and retry budgets. Its exit logic accepts partial success for certain critical nodes. Kiros should evaluate each required acceptance criterion under the active delivery policy when selecting a shipping action. The Bombadil example supplies a concrete property and action generator. Reproducing a discovered violation can diverge, so a replay that diverges gets its own observation and the original trace survives for inspection. [Attractor specification](../vendor/attractor/attractor-spec.md) · [Bombadil example](../vendor/bombadil/examples/cat.ts) · [Replay and shrinking](../vendor/bombadil/docs/manual/src/04-workflows.md)

Stripe's public Minions account describes prewarmed devboxes and blueprints that combine agent tasks with ordinary code. Its described CI loop gives the agent one repair opportunity before returning work to a person after another failure. Kiros adopts declarative ownership of deterministic steps, an isolated environment and explicit retry budgets. The source for this decision is Stripe's published architecture. StrongDM's scenario and service-double strategy informs independent checks where the product relies on third-party behavior. [Stripe architecture](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents-part-2) · [StrongDM factory](https://factory.strongdm.ai/)

StrongDM also sets a deliberately high token-spend heuristic. Kiros carries forward its challenge to automate human effort. Each run exposes its cost and intervention history, and teams judge the result by accepted shipments, escaped defects and attention per change. A budget is a ceiling chosen by the owner. Google's study of code review at Google documents ownership and readability responsibilities in a human-review workflow. The design decision for Kiros is to preserve accountable owners and access to the diff when work is reviewed through an artifact or approved automatically. [StrongDM's engineering principles](https://factory.strongdm.ai/) · [Google's code review study](https://research.google/pubs/modern-code-review-a-case-study-at-google/)

### Verification and maintenance

From the Kiros root, run the standard-library verifier to check all SHA-256 digests and executable bits. It also checks for missing or unlisted files inside each upstream package directory. Pass a directory of original Git clones to verify every copied file against its blob and mode at the exact pinned commit. Name the clones `cursor`, `factory`, `codeaf`, `attractor` and `bombadil`. Both Cursor packages use `cursor`. The checks run offline once the Git objects are present.

```sh
python3 vendor/verify.py
python3 vendor/verify.py --source-root /path/to/upstream-clones
```

Both checks passed on the 738 frozen files. The seven Factory test scripts and 45 pstack `watch-pr` tests passed against these copies. CodeAF, Attractor and Bombadil received source and digest verification. The following commands reproduce the two execution checks with Bash, Git, Python 3, Node, npm and Bun available. Factory uses disposable local fixture repositories. Read the suite's output because its gates fixture reports a skip when Node or npm is unavailable.

```sh
bash vendor/factory/tests/run.sh
(cd vendor/pstack/skills/poteto-mode/scripts && bun test watch-pr/policy.test.ts watch-pr/github.test.ts)
```

For an update, select a new upstream commit and compare its files, license notices, role defaults, dependency declarations and test changes with the pinned tree. Refresh an entire declared package subtree when its internal relative references depend on it. Refresh each selected excerpt and its tests together. Export the selected Git blobs byte-for-byte, preserve Git mode, update the manifest in the same change and rerun both integrity checks. Run affected upstream tests and the Kiros adapter's conformance scenarios before promoting the new pin. Existing runs retain their resolved pack version and profile revision. Changes specific to Kiros belong in its adapter, wrapper or profile, so future maintainers can audit the upstream delta separately.
