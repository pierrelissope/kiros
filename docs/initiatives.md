# Initiatives and plan revisions

In Kiros Web, an initiative appears as a parent objective. Expand its row in **Objectives** to follow each part. Open the parent to see the original ask, target branch and dependencies, then approve the plan. Each part can be accepted separately. The combined result needs a final check.

<figure class="doc-flow">
<figcaption>An initiative connects independent objectives</figcaption>
<ol>
  <li><strong>Operator</strong><span>Approves a plan revision and makes product decisions.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Coordinator</strong><span>Tracks dependencies and sends targeted corrections. Verifies the combined delivery.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Objective owners</strong><span>Each owner plans and verifies its own work. An independent reviewer assesses the saved revision when required.</span></li>
</ol>
</figure>

## Approve the plan and start agents

An initiative always needs your approval. Read the objectives, acceptance criteria, dependencies, and **Target QA authorization** commands. Approve the revision shown in the heading. You can authorize owners and reviewers to start for that revision.

**Lost the coordinator terminal?** Open **Plan controls**, then select **Start or resume coordinator**. It picks up from the saved event cursor without duplicating active owners.

**Work still queued?** Check prerequisites and launch permissions, then look at capacity in **Settings**. Each project starts with two owner slots and one reviewer slot. Waiting coordinators leave the owner slots free.

If Kiros can’t confirm protection against paid overages, it waits for explicit permission. It keeps the selected runtime. Authorizing a launch doesn’t cap spending at the provider.

## Revise a live plan

If an API contract changes, identify its consumers before approving a replacement graph. Keep evidence for unaffected members. Revisit the API and dependent UI together. Use **Revise proposal** to save changes for a new approval. Find earlier approvals under **Plan revision history**. The old approval applies only to its revision.

Use `initiative.get` to compare the revision and grants. Send the revision you read with `initiative.propose`. After approval, verify the affected members and authorize the new QA commands. A stale revision calls for a fresh read.

[Dependencies and decisions](dependencies.md) · [Decisions and approvals](decisions.md)

## Verify the target commit

Put required preparation commands before tests in the project's `checks`. Review the exact commands when you authorize target QA. Kiros runs the configured project checks in order in a fresh checkout of the target commit, with a temporary home. It runs each distinct command once and then runs the remaining acceptance scenarios in the same checkout.

If a project check that is outside the acceptance scenarios fails, Kiros records the command and its output, skips the remaining commands and leaves the initiative open. Resolve the project check failure and select **Verify target commit** again. Use a product correction when an acceptance scenario actually ran and failed.
