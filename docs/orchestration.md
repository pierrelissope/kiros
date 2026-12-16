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

Update the installed Kiros CLI used by Herdr before enabling the new roles. Serving Web from a checkout does not update the command in existing worker terminals. The CLI must resolve `kiros playbook kiros-triage`, `kiros-coordinator`, and `kiros-review` from the same release as Web.

1. Open **New request** from the sidebar, keyboard shortcut `n`, or search palette. Describe the issue, requirements and prior decisions together in **Request**. Select Codex or Claude and choose **Submit and start triage**. **Start work automatically after triage** is checked by default here. It authorizes the selected runtime to start one owner for a single-objective route. Initiative work still needs approval of the exact plan and its permissions. Follow triage in **Initiatives**. To queue a classic objective and launch it separately, choose **Direct objective** under **Advanced options**. Switching preserves the request and its files. The intake worker investigates, extracts explicit constraints from the original prose, and records the route, evidence and next action. Use the inbox only for a product decision the worker cannot resolve. A capability that already exists comes back with a demonstration.
2. Open a proposed initiative and inspect its members and prerequisites. Use **Revise proposal** to amend an acceptance criterion, a prerequisite or a check. Approve the exact replacement revision. Authorize owner and reviewer launches for that revision if you want the coordinator to advance them without asking again. The coordinator consumes initiative events and preserves its place across restarts. When a coordinator terminal is lost, use **Start or resume coordinator**. Confirmed lost terminals can be replaced without recreating existing owners.
3. Inspect the active assignments and why each one is held. When provider spending protection is unknown, the queue waits for explicit launch approval. The **Settings** page controls project capacity and independent-review policy. The default pool has two author slots and one independent-review slot. Waiting coordinator sessions do not occupy author slots.
4. Open **Read with feedback** or **Review result and feedback**. The assigned reviewer gets the exact saved commit in an isolated worktree. A blocking verdict sends authorized corrections to the owner, and a fresh result receives a fresh reviewer verdict. When work is held, use the reviewer or correction launch action. Record arbitration for contested findings. Human acceptance is a separate action on the latest eligible result.
5. In **Conversation**, ask the current worker a side question without resolving a pending decision. Save and edit feedback before submitting it once. **Organize notes** uses the private read-only fork to suggest how to fill the three draft fields. It leaves them editable and requires an explicit submission before requested changes enter the workflow. Earlier review versions remain readable. **Download HTML** exports the artifact without private feedback.
6. Review the exact project, per-member and combined target acceptance commands before authorizing them on the current proposal. Missing criteria, a revised graph or changed commands hold QA. Once the reviewed commits are in the target history, Kiros runs the authorized checks at that exact commit and records the expected and observed behavior. A failure keeps the initiative open. Request a targeted correction, integrate the new result, and verify again.


### Use private attachments

Put the caret between paragraphs and paste a screenshot with Ctrl+V or Cmd+V. The image appears where you pasted it. Keep typing below it, or add another image. **Attach files** opens the picker. You can also drag files into the message. Remove a file from the draft with its **Remove** button.

The same editor is available for requests, direct objectives, questions and replies in private worker chats, context, follow-ups, inbox decisions, review feedback, arbitration and correction scopes. It accepts PNG, JPEG, GIF, WebP and UTF-8 specifications in Markdown, plain text, CSV, TSV, JSON, YAML and XML. Each message can hold eight files totaling 15 MiB. Images can be up to 5 MiB each and text files up to 64 KiB. File content is validated at upload. PDFs, office documents and archives are outside the supported list.

Kiros uploads on send or draft save. Files live under `kiros-core/attachments` in the repository’s shared Git metadata directory, outside the tracked tree. Isolated Kiros worktrees use the same local store. A saved marker maps its position in the message to the exact file; `kiros show` prints that mapping. A missing file appears as unavailable. Remove or reattach an unavailable file before trying to send it again. Files and feedback stay outside the generated HTML and PR. Delivery checks reject private attachment references, exact inline image data and exact image copies in the outgoing Git history. The exact-copy check covers images. Review copied text, re-encoded images and content transcribed by an agent before sharing.

Private questions send specs and image content to the selected provider in the read-only fork. Closing the chat clears its on-screen transcript. Each question includes up to five recent exchanges. Previous files are eligible only if referenced by those exchanges and fit within the same eight-file and 15 MiB limits. New attachments take priority. Files uploaded by a failed send or an earlier saved draft remain in local project storage.

The examples above describe decisions a coordinator and reviewer still have to reason through. Kiros records those choices and enforces the available gates. Launch grants provide scope for the selected runtime, but Kiros has no confirmed provider guarantee against paid overage. It does not choose a fallback provider. Git integration currently requires commit ancestry. A squash merge that drops the reviewed commit requires a freshly verified result on the target history. [Local API](api.md#orchestration) · [Acceptance evidence](orchestration-coverage.md)
