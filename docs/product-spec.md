# Kiros v2 product specification

**Release target · English public interface · Normative user behavior**

An engineer asks for a change once and can return when a product decision, an access decision or a delivery result needs attention. Kiros gives the person control over the outcome, the agent control over the investigation, and the delivery system control over the effects it can actually authorize. Measure success by useful changes delivered per engineer-week, engineer attention per accepted change, and the quality of the software that ships.

The design target is an engineer who can ship a change without writing its code or reading its diff line by line. The agent authors the change. The reviewer can judge the behavior from a running example, check the evidence against the requested outcome, or inspect the underlying diff. A team decides which classes of change can ship unattended. Every repeat intervention is a candidate for improving the factory.

## The product people receive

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

## One change from conversation to shipment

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

## What users authorize

| Moment | What the person or policy sees | What assent grants |
| --- | --- | --- |
| Install | Proposed tracked files, detected capabilities with provenance, initial delivery rights, state location and sharing | The specified local installation. Connecting an external provider uses its own identity flow. |
| Dispatch | Target repo, intent revision, acceptance criteria, runtime, budget and stop point | One scoped run under the selected profile. A standing intake policy must bind the trusted source, project and class of work. |
| Question | Needed decision, options, suggested choice, consequence, blocking unit and evidence | The selected answer for the referenced question. Changing accepted scope creates a new objective revision. |
| Review | Current subject, evidence by criterion, existing debt, independent signals and remaining unknowns | A review verdict. Delivery authority separately determines who may request or approve an effect. |
| Deliver | Actor, repo, target ref or environment, exact subject, checks, requested action and recovery path | One eligible delivery to that target. Forge and deployment protections also apply. |
| Improve | Friction recurrence, affected scope, proposed remedy, owner, evaluation and rollback | An improvement objective. Making its result a team default uses normal project governance. |

Grant each action explicitly. A ceiling bounds how far the work is allowed to go. The actual actions available are the intersection of the user's dispatch grant, repository profile, current organizational policy, adapter capabilities and provider rights. A merge allowance does not confer deploy or rollback authority. A solo maintainer can assign multiple roles to one identity when the effective rules permit it. Independent review needs a different eligible identity and execution context.

## Minimum data people must be able to recover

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

## Investigation and workflow selection

Default routing pairs bugs with reproduction, features with a vertical slice, refactors with characterization, performance work with before/after measurement, and explicitly dispatched research with investigation. The evidence needed to satisfy the request determines the workflow. A task may start as investigation and produce either an answer, a reproducer or a proposed implementation. A promotion that adds effects beyond the granted scope requires a new grant. Playbook selection and switches appear in the run history with a reason.

The owner frames a plan before expensive execution. It records observable outputs and dependencies only when useful. A dependency names the result a downstream unit consumes. Overlapping files inform scheduling and integration. A dependent implementation waits for a verified upstream revision actually available on its base. Cycles are rejected with the path. On a conflict, preserve both candidate refs, refresh the target, resolve in an isolated checkout and repeat affected checks. Failure or cancellation upstream leaves the blocked item and cause visible. No new capacity is consumed while all its units wait.

Use parallel agents when distinct outputs can be integrated, or when independent review is required. The parent records the grant, scope, budget, cancellation policy and referenced artifacts for each child. A child cannot widen authority or increase the parent's aggregate budget. An adapter without delegation uses a supported sequential path if independence requirements still hold. Otherwise the UI identifies the required verifier or capability. Project configurations select models by available role and capability; example model names in imported files remain upstream content.

## Trust that permits delivery

1. **Repository memory.** Treat the directory structure as the agent's map of the domain. When a broken pattern turns up, search its callers and sibling implementations, replace each confirmed occurrence within scope, and put the invariant behind an API, type, lint or test. Track remaining occurrences outside the grant as linked work. A deterministic regression should fail for the original reason and pass for the fix. For refactors, capture existing callers' behavior before moving code. Teams can keep comments for external constraints or history and enforce a stricter local convention through their profile.
2. **Reproducible environment.** A verifier can check prerequisites, start a clean instance, seed a known identity and dataset, exercise a public entry point and clean up its own resources. Persist evidence before cleanup. Concurrent runs get separate ports, workspaces and mutable fixtures. A worktree alone does not isolate a shared database.
3. **Before and after.** For a reproducible defect, require an observation of the original failure for the intended reason and success on the fix. Record cases that were already failing, newly failing checks, missing/renamed baseline checks and changes to check bodies or coverage. An environment crash is inconclusive. An intermittent issue carries trial counts and conditions until it has a stable reproducer. Policy decides what is sufficient.
4. **Human-readable evidence.** The operator sees an expected value beside the observed value, a revision and a replay action. A UI can add a video of the interaction, an API can show a response, a CLI can show output and exit status, and a migration can show invariants or reconciled counts. Visual evidence describes only the exercised path. Artifact access and retention apply to every attachment.
5. **Independent checks.** Protected CI and an independently granted verifier can attest to the candidate. A changed verifier, acceptance criterion or ruleset must be visible to the reviewer. Candidate edits cannot lower the rules that govern the delivery of those edits. A waiver carries the missing proof, granting authority, expiry and scope; checks marked mandatory and unwaivable stay blocking.
6. **Selective depth.** Property-based UI exploration can use Bombadil to discover a counterexample. Record the trace, attempt replay and promote a stable case to regression coverage. A TLA+ model can explore ownership transitions after a crash. A Lean proof can justify a formalized invariant. Their outputs use the ordinary evidence contract with explicit assumptions. None is a universal installation dependency.

## Autonomous operation and interruption

The operator selects reversible work, a spending envelope and a delivery ceiling separately. Support at least local patch, draft PR, conditional merge and explicitly configured delivery to a named environment. Hosted use authenticates each participant and supports organization constraints plus narrower repository policy. The local process can run under one operating-system user. A chat message, an arbitrary JSON actor field or a copied playbook cannot mint privileges.

Pause preserves state and stops new work from being admitted. The holder checkpoints or the lease expires. Resume starts from the last durable checkpoint with a fresh lease when necessary. Cancellation fences future writes and requests cleanup. A request already accepted by an external provider is reconciled, linked and surfaced, including any needed compensating action. Rollback uses an explicit authorized delivery against a known artifact or revision and its own eligibility checks.

An investigation may finish with an answer or “already fixed on target.” An implementation can finish with checks unavailable, a staged patch or a PR awaiting review. Status reports the achieved outcome and remaining work honestly. A product can declare “shipped” only when the evidence of its selected destination exists, including the actual merge or environment receipt where requested.

## Continuous improvement

A friction records a cause, context and impact. Confirmation of an improvement needs a stated denominator and observation window for the eligible runs. Default to the smallest effective remedy. Fix product behavior and guard it in the repository. Fix startup and fixtures in a named capability. Fix a repeated sequence in the playbook pack. Put a rule requiring human judgment in versioned, scoped project guidance. Keep the event history and decisions in the registry. Sharing occurs only at the selected scope and with access to the underlying artifact.

A maintainer can group occurrences, archive noise or open an improvement with linked examples. Evaluation pins the old and new profile or pack, selects representative tasks and at least one counterexample, and registers the promotion rule before running. A new check must detect the original issue and accept a known-good case. An efficiency improvement must show its effect on comparable opportunities. Record inconclusive outcomes, regressions and rollbacks. Organization adoption requires an explicit pack version and rollout, with repositories able to see the diff and retain a permitted pin.

## Team acceptance

A user with a supported runtime can install and ship using their own terminal. A separate team can operate Kiros with a shared service and their own runners. A third party can submit work, render decisions or verify a candidate using the published protocol alone. All three must handle interruptions, a stale candidate and a missing verifier consistently. The package's detailed release tests cover those paths. [User journeys](user-journeys.md) · [Acceptance catalog](acceptance.md) · [Integration contract](integration-contract.md)
