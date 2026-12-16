# From request to delivery

> The examples explain the product workflow and its decision rules. [Use this workflow](#use-this-workflow) covers the available controls and current limits.

Suppose you ask Kiros to redesign notifications. You want to keep alerts that require a decision, group the rest and understand what is waiting. How does Kiros turn that request into a verified inbox on the target branch?

## 1. Qualify the request before coding

Preserve the original text, attachments, explicit criteria and previous decisions. Inspect project practices, code, the version in use and related work, including past deliveries. Explain the chosen route with evidence. Reuse decisions already made in a supplied spec.

```text
Request
  ├─ Already available? ───► Demonstrate or document
  ├─ Work in progress? ────► Offer to link it
  ├─ Reported defect? ─────► Reproduce on the relevant version
  │                           ├─ Confirmed → fix and retest
  │                           └─ Unconfirmed → report attempts
  ├─ Technical unknown? ───► Investigate or prototype ─┐
  ├─ Missing product call? ► Ask a focused question ───┤
  │                              Resume framing ◄─────┘
  └─ Defined outcome
       ├─ One coherent delivery → objective with steps
       └─ Independent outcomes → plan for approval
```

“I get every alert twice” might come from duplicate events on the server or two browser tabs. Replay one event, compare identifiers and record the version tested. If reproduction fails, keep the report *unreproduced* and ask for the missing sequence. When a fix already exists on the default branch, check the installed version too.

A missing product decision can affect just one part of the work. How long to retain read alerts should have little bearing on reproducing duplicates.

## 2. Choose the unit of work

| Unit | Meaning | Example |
| --- | --- | --- |
| Request | Original intent | Reduce inbox noise |
| Step | Verifiable action within an objective | Replay an event twice |
| Subagent | Delegated task | Check mobile layout |
| Objective | Independently acceptable outcome | Deduplicate alerts |
| PR | Git delivery unit | Integrate the new model |
| Initiative | Shared outcome across objectives | Redesign notifications |

**Multiple steps.** One owner can reproduce, fix, test and present a duplicate alert within one objective. File and step counts alone do not justify splitting it.

**Multiple phases.** Separate outcomes when responsibilities, approvals or integration paths differ. Specify shared files, starting branches, acceptance evidence and landing order. Independent PRs can branch from the target. Stack a PR on another when it needs the code below it.

Kiros adapts the methodology of [Pstack](https://github.com/cursor/plugins/tree/398a4386fc824cb5e5aa538b156fccc93c73857a/pstack), bundled under its MIT license. The `poteto-mode` router selects a workflow. Kiros records the selection, steps, dependencies and permissions.

| Situation | Workflow and outcome |
| --- | --- |
| Understand behavior | `investigation` produces an evidence-based answer. |
| Compare interactions | `prototype` tests a hypothesis with a disposable experiment. |
| Fix or build | `bug-fix` or `feature` verifies the change on the affected surface. |
| Prepare several deliveries | `multi-phase-plan` stops after planning. Execution requires approval. |
| Cross-cutting work without a suitable workflow | `figure-it-out` defines verifiable phases for the problem. |
| Follow a PR | `babysit` follows checks and review threads. Merge policy applies separately. |

### A feature with multiple steps

To add a “Pending decisions” filter, the owner traces data flow, selects a model and identifies prerequisites, independent work, shared writes and the smallest useful breakdown. Once the contract is settled, the owner can delegate separate parts. Concurrent changes to shared state require explicit coordination.

```text
Trace data → agree on the filter contract
              ├─ API filtering and tests ───┐
              └─ Web state and rendering ───┤
                        Verify together ◄───┘
                         → review → delivery
```

Test an empty list, a pending decision and resolution from another tab. The filter should update while other alerts remain accessible. Prepare small verifiable commits. A runtime handoff resumes the saved plan. A new request on a saved review goes through routing again.

## 3. Coordinate objectives

```text
Operator ◄──── decisions and questions ────► Coordinator
                                                 │
                       plan, revisions and final QA
                                                 │
                  ┌──────────────────────────────┴──────┐
              Objective A                          Objective B
                Owner A                              Owner B
                ├─ Subagents                         ├─ Subagents
                └─ Independent review                └─ Independent review

Kiros Core persists state, evaluates dependencies and admits work.
The coordinator responds to events.
```

The coordinator explains blockers, arbitrates cross-objective conflicts and verifies the overall outcome. Decisions, deliveries, and plan revisions give the coordinator a reason to intervene. Each owner organizes work and records a checkpoint for a runtime handoff. The reviewer remains independent of the author.

### When multiple conditions must hold

```text
A  Design ── human approval ───────┬──► C  Inbox
                                   │     ▲
                                   │     │
B  API ───── PR merged ────────────┼─────┘
                                   └──► D  Preferences
E  Migration ─────────────────────────► proceeds independently

C + D + E integrated on the target ───► Final QA
```

| Event | Eligible work |
| --- | --- |
| Design awaits your response | B and E continue. C and D wait. |
| You request changes | A resumes. Approval of an older version does not cover its replacement. |
| You accept the new design | D starts. C still needs B to merge. |
| B merges | C becomes eligible when capacity permits. |
| C, D and E are integrated | The coordinator exercises the whole workflow on the target. |

All blocking conditions must hold. Advisory review stays visible while work proceeds. Distinguish an available result (`ready`), acceptance (`done`), a merged PR (`merged`), verified integration (`integrated`) and a named signal (`signal:NAME`). Decisions and independent verdicts each have a scope. An open PR alone grants no approval.

Reject cycles and identify the path involved. Replaying an event after restart should find existing work. When the spec changes, describe the change, assess affected results and reopen only the relevant branches of the plan. Preserve valid evidence and approvals.

## 4. Determine the necessary review

The project sets checks according to risk. During framing, identify the evidence, reviewer and blocking conditions. Adapt this example policy to the project. Mandatory project rules take precedence.

| Change | Verification | Human involvement |
| --- | --- | --- |
| Typo | Proofread and build docs | Optional if project policy allows |
| Localized defect | Reproduction, regression test and fix review | When uncertainty or risk warrants it |
| New interaction | Real workflow, accessibility and UX | Approve before releasing dependent work when required |
| Runtime change | Architecture, interruption recovery, Claude and Codex compatibility | Before sensitive choices covered by policy |
| Multiple objectives | Spec coverage and combined integration | At agreed milestones and for product arbitration |

Several checks can share one review round.

| Perspective | Question |
| --- | --- |
| Code | Is the change correct and maintainable? |
| Architecture | Does it respect existing boundaries and contracts? |
| Functional | Does the user get the intended outcome? |
| QA | Can someone reproduce that outcome in the intended environment? |
| UX | Is the interaction understandable, including failure states? |
| Spec | Does every requirement have evidence? |
| Integration | Do the objectives work together on the target? |
| Delivery | Was the actual HTML template used and do screenshots support the claims? |

Skipping optional human review grants no additional merge permission. If a required independent reviewer is unavailable, show why work is waiting.

## 5. Correct, arbitrate and version results

```text
Result v1 → owner checks → independent reviewer
                             ├─ Confirmed defect → fix v2 ─────┐
                             ├─ Disagreement → arbitration     │
                             └─ Passed → human review if due   │
                                           ├─ Changes ─────────┤
                                           └─ Accepted         │
                 Verify again ◄────────────────────────────────┘
```

Record each finding’s author, severity, evidence, affected revision, response and disposition. Recheck fixes and regressions. One passing round suffices. Approval applies to the reviewed content.

| Situation | Next action |
| --- | --- |
| Confirmed blocker | Fix and supply a verification scenario. |
| Factual challenge | The owner supplies counterevidence. The reviewer confirms or withdraws the finding with reasons. |
| Persistent disagreement | Seek an independent opinion or coordinator arbitration. Reserve product decisions for the operator. |
| Preference outside project rules | Treat as a suggestion. |
| Out of scope | Offer a linked follow-up without silently expanding the delivery. |
| No progress or budget exhausted | Pause affected work. Present attempts, conflicting evidence and the decision needed. |

### Read and respond at your own pace

Read the full-width HTML artifact from top to bottom. Open a conversation as needed. Asking about a pending decision leaves it open. Dictate or type several notes as you read. Edit the summary, move optional suggestions out of scope and submit requested changes together. Visual annotations remain optional.

```text
v1   Duplicate reproduced and mobile layout clipped
     └─ Two changes requested
v2   Duplicate fixed, mobile layout still clipped
     └─ One finding reopened with a new screenshot
v3   Desktop and mobile flows verified
     └─ Revision accepted, history preserved
```

Keep each version fully readable. A change summary collects responses, differences and new evidence. Share a standalone version with the PR, including demonstrations, technical choices, risks and limits. Exclude drafts, private conversations and private practices. Keep the PR description useful even without access to the artifact.

## 6. Manage capacity and learn

Limit concurrent launches and reserve capacity for review. Eligible work may queue. Explain why and reassess the queue when capacity becomes available. Preserve explicit Claude or Codex selection and prefer Codex when unspecified.

Where reliable, account for short or daily windows, weekly limits, resets and a reserve. Estimated quotas cannot guarantee zero paid usage. If that protection cannot be established, hold the affected automatic launch and explain why. Never silently enable paid overage.

Reuse [friction reports](examples.md). Three rounds addressing the same issue on one objective count once. When the same cause recurs across two distinct objectives using the same playbook, propose a practice with evidence. Keep private preferences separate from shared rules. Group notifications around actionable decisions.

## 7. Prove the combined delivery

```text
Integrated objectives → record target branch and commit
                      → exercise original acceptance criteria
                        ├─ Failed → fix, integrate and retest
                        ├─ Unavailable → keep initiative open
                        └─ Documented pass → close
```

For the inbox, emit the same alert twice, confirm one entry, open the linked decision, respond and reconnect. Verify that no redundant alert appears. A migration can reintroduce a duplicate even when each PR passed its own tests. The coordinator records the scenario, branch, commit, observations and verification limits.

## Use this workflow

Use [the local API](api.md#orchestration) to submit and route requests, propose an initiative, and approve a specific revision. The **Initiatives** page in Kiros Web shows the requests, graphs, approvals, assignments, blocking conditions, and final QA history.

For example, run these two commands in a configured checkout. Keep the request ID when retrying the submission.

```sh
echo '{"method":"request.submit","params":{"id":"duplicate-alerts","text":"I get every alert twice."}}' | kiros api
echo '{"method":"request.route","params":{"id":"duplicate-alerts","revision":0,"route":{"kind":"unreproduced","rationale":"The current build did not duplicate the fixture event.","evidence":["Replayed one event in two tabs on the candidate build."],"report":"Provide the original event sequence to compare environments."}}}' | kiros api
```

- **Admit work.** For a single objective or confirmed bug, call `request.admit` with the current triage revision. For independently approved outcomes, call `initiative.propose` with the member graph. An operator approves the current proposal with `initiative.approve`. A changed requirement creates successor assignments for affected members and their dependents. Prior results remain readable through the source links.
- **Dispatch.** Queue an eligible objective with `dispatch.enqueue`. Run the next eligible manual ticket with `dispatch.run`. The project defaults to three slots, with one reserved for independent review. An unattended ticket is held because Kiros has no confirmed provider safeguard against paid overage. A coordinator can run `kiros initiative-wait ID AFTER` to wait for the next scoped events without repeated agent turns. Read earlier events with `initiative.events`. Starting coordinator turns automatically and provider quota routing are outside this release.
- **Review.** An operator assigns an existing independent Herdr terminal with `review.assign`. From that terminal, use `review.checkout` to open an isolated worktree at the saved commit. Record the verdict, findings, and evidence with `review.submit` for the supplied digest. Replace an unavailable reviewer by naming the previous terminal and recording the reason. Initiative members require independent review by default. A clone can also set an independent-review threshold for PRs. Finishing independent review leaves any human acceptance condition and the merge policy in force.
- **Respond.** In an objective with HTML, choose **Read with feedback**, then **Conversation**. Save a draft and edit it before submission. A question forks the current worker without resolving a pending decision. Only the requested-changes field enters the follow-up. Read earlier versions from the version selector. **Download HTML** exports the artifact without private feedback.
- **Verify the target.** Configure project checks that exercise the combined behavior. Run `initiative.qa` against the approved graph revision after the reviewed commits are in the configured local branch history. Use `initiative.correct` to record which assignment must fix a failing attempt. Run QA again after that correction is integrated. Closure applies to the tested target commit and current result versions. A moved target needs fresh evidence.

The decision rules and review perspectives above guide the coordinator and reviewer. Kiros records their choices and enforces the available gates. The Web initiative view is read-only. Independent reviewer selection, escalation decisions, and final QA scenario design stay with the operator and coordinator. Git integration currently requires commit ancestry. A squash merge that drops the reviewed commit requires a freshly verified result on the target history.
