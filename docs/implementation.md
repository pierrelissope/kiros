# Reference implementation and v2 release criteria

## Boundaries and implementation order

Build a local control plane, the hosted equivalent and an English skill distribution against a shared schema and fixture corpus. Use the same domain reducer for both deployments. The reference design uses SQLite for a single-host registry and PostgreSQL transactions plus an artifact store for multi-host service operation. SQLite can back the hosted contract on a single authoritative host during development. The optional PostgreSQL backend shares registry, artifact, pool and provider state across service replicas. Configure its shared protected inputs and recovery procedure before admitting work. The transport, conformance corpus and resulting user behavior are public. Storage engine and application language are private implementation choices. [Operate a PostgreSQL-backed factory](postgresql.md)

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

## Transaction model and storage

[store.sql](../contracts/store.sql) is a runnable reference layout for local control-plane storage. It includes a scoped resource projection, immutable objective revisions, ordered events, deduplication receipts, leases, immutable inputs and an outbox of delivery effects. Opaque extension metadata can live in resource documents. Additional operational indexes, artifact storage, access mappings and telemetry are implementation-specific.

For each mutation, validate the wire envelope and authenticate the caller. Resolve its membership and scoped authority. In a write transaction, look up the caller's operation key and request digest, return a previously committed semantic result for an equivalent retry, check the declared resource version, evaluate the transition and reserve capacity. Insert immutable records, update projections and append scoped events with monotonically allocated sequences. Persist the response payload and required external work in that same transaction. Commit before calling any provider. A retry gets the appropriate transport correlation ID even when its semantic receipt already exists. The wire contract defines comparison fields and retry errors.

Use a separate transaction for a provider observation. On callback or poll, verify the provider identity and bind its observation to the exact effect. Advance the delivery and append its receipt under compare-and-set. If the external effect has ambiguous status, reconcile against a durable provider key and exact target. Retry an effect only when the adapter can prove absence or guarantees idempotent application. If a provider cannot offer either, leave the outcome reconciling and show a decision to an operator. Expiry of an internal lease cannot undo an external merge.

Snapshots and exports carry the protocol major, scope, captured event positions, record versions, immutable policy/pack/evidence references and content digests. Audit receipts survive artifact expiry. Restore verifies digests, imported scope mapping and event continuity before enabling workers. Default to a paused controller on restore; reconcile previously issuing effects before resuming execution. Paginated consumers need a consistent snapshot plus cursor as described by the integration contract. New implementations may change private indexes without changing public record IDs.

## Scheduling and stage coordination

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

## Choosing the subject

For code changes, retain the exact baseline object ID, candidate object ID, repository binding, objective revision, runtime and configuration pins. If no code changes are needed use the verified base as the candidate. A detached verifier may run independently, writing an attestation about the original implementation subject. Its own lease, identity, configuration and environment remain attributable. Treat an unpublished local commit as unavailable to a remote verifier until the authorized adapter transfers or exposes it. For a release, bind the built artifact digest to the source revision, target environment and previous deployment identity. A green check on a source branch is insufficient to identify a deployed binary.

When the target branch changes, evaluate the *integration result*. Use a provider mechanism that fences the approved base as described in the host contract. On a changed base, materialize and test the new integration subject before seeking fresh decisions. New subject-specific approvals follow the binding rules. A target that moved between review and publication causes a refused provider precondition or reconciliation; this is a normal branch of the workflow. For GitHub record the PR URL/number, target branch, head/base observations and actual merge SHA when available. Use CI against a submitted draft PR where protected CI starts only after the PR exists.

## The delivery evaluator

The evaluator returns eligibility plus ordered, machine-readable reasons and affected IDs. Re-evaluate immediately before claiming an external effect. The query consumes a frozen subject, current effective policy, caller rights, observed target, changed paths, immutable evidence and live decisions. No third-party model participates in the final allow/deny comparison.

1. Resolve repository membership, requested action and resource scope. Require a live actor grant and a provider capability for the action. Validate the dispatch ceiling and exact target. Recheck authority under current organization rules. Apply the stricter combination of rules admitted at dispatch and at publication. A tightened rule may require a new pinned run or a fresh bound decision.
2. Require the current eligible objective revision, run subject, candidate and intended target. A later scope revision supersedes prior delivery eligibility. Reject a policy or head mismatch; show the stale component. For an environment verify its current deployment identity and release digest. Rollback has an explicit, target-specific grant.
3. Resolve baseline and candidate file inventory. If their diff cannot be determined, block path-dependent effects until it is known. Evaluate matching rules as specified in the profile. For merge, deploy or rollback, include all required criteria of the selected objective revision. Resolve each named check to an immutable definition digest. A check may cover multiple criteria via distinct check observations.
4. Resolve all authoritative observations for the subject. Require an admissible producer, the expected definition, accessible required artifacts, a compatible environment and the same scope. For a given producer, subject, criterion and definition, an observation supersedes only an explicitly linked, authorized prior observation. Conflicting active verdicts from required producers block until reconciled by rerun or explicit authorized exception. The client cannot cherry-pick only the favorable IDs. Store the complete accepted evidence set in the action binding.
5. A verdict of pass meets its criterion. A failing regression, new unresolved failure, removed required coverage, unavailable or inconclusive result blocks its obligation. Known baseline debt may satisfy a narrowly defined preservation criterion when the *comparison check* itself passes with the named debt recorded and no new regression. A test failure keeps its observed failure verdict. An authorized exception can cover an explicitly waivable check and applies only to its bound subject, target and lifetime. Required user outcomes that the effective policy treats as unwaivable stay blocking.
6. Evaluate actor separation, roles, count of distinct approvers, expiry, revocation and any protected provider checks. One decision binds one action and target. Confirm every external precondition and reserve a semantic effect identity in the transaction. A successful response to delivery.request means the work has a receipt. Report success only when the destination confirms the effect.

On denial, display the smallest set of actionable reasons with the responsible party and recovery operation. An unreadable protected artifact can be checked by an authorized verifier whose permitted attestation is visible. Redact private evidence details for unauthorized clients.

## Reference to existing work and migration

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

## Decisions after challenge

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

## Operating the release

Track throughput and failure modes by workspace, repository, class of task and policy version. Count accepted deliveries over eligible engineer-weeks. Include abandoned or manually completed work in attempt and cost totals. Record active human minutes only with an explicit signal or a stated sampling method. Distinguish wall time waiting for a decision from active reviewer time. Compare cohorts with similar task mix and record sample size. Keep score of new regressions, reopenings, rolled-back releases, false blocks and escaped defects. A successful run and an accepted improvement each need their own outcome measure.

To ship v2, run the [journeys](user-journeys.md), [host tests](host-conformance.md), [integration conformance](integration-contract.md) and [failure matrix](acceptance.md) against both local and hosted implementations where applicable. Publish compatibility by runtime, provider, feature and release version. A missing capability appears as unsupported with a concrete behavior. A release must have a documented update/rollback path for profiles, packs and persisted state, and attribution for every upstream file.

## Reference workflows in the current implementation

The comparison uses actual runtime entry points and the [pinned sources](upstream-reuse.md). It distinguishes a route that can be admitted from a workflow that has exercised each dependency on a real runtime.

| Reference | Exercised path in Kiros | Remaining qualification or implementation |
| --- | --- | --- |
| pstack | The entry skill chooses from the installed catalog and records the route and reason. Kiros admits a dependent plan atomically and supplies completed dependency summaries to the next worker. | Execute and verify native leaves such as `architect` and `arena` across runtimes. Qualify more of the vendored routes and retain results at their step boundaries. |
| Factory and CodeAF | An enrolled check can replay a new test against the old product. Protected case inventories distinguish retained known failures, new red, missing cases and regressed sentinels. An existing fix can carry evidence at the pinned base. | Expand command discovery beyond safe manifest and CI patterns, and expand the independently verified fixture corpus. |
| Stripe and Attractor | Local attempts carry forward failures and checkpoints within the admitted repair budget. A phased plan joins units through explicit dependencies. | Provision reusable workspace preparation and run a candidate-bound repair loop for protected CI failures. |
| Benny | An authorized client can supply a structured proposal and select a playbook for dispatch. Each source event has a stable receipt. | Connect semantic triage for raw messages and exercise the handoff from a support thread through reproduction to a draft PR. |
| StrongDM | A project can enroll a separate verification origin and protect assertion sources. | Qualify a representative scenario suite with service doubles as a separately enrolled verifier. |
