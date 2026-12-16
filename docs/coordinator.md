# Coordinator and parallel execution

The coordinator explains blockers, arbitrates cross-objective conflicts and verifies the overall outcome. Decisions, deliveries, and plan revisions give the coordinator a reason to intervene. Each owner organizes work and records a checkpoint for a runtime handoff. The reviewer remains independent of the author.

## Which objectives can run?

<figure class="doc-flow">
<figcaption>Five objectives, three paths to final QA</figcaption>
<div class="dependency-map">
<div><div><strong>A · Design</strong>Human approval</div><div><strong>B · API</strong>PR merged</div><div><strong>E · Migration</strong>Independent</div></div>
<svg viewBox="0 0 300 36" preserveAspectRatio="none" aria-hidden="true"><path d="M50 0V36 M50 0V15H130V36 M150 0V19H170V36 M250 0V36"/></svg>
<div><div><strong>D · Preferences</strong>Needs A</div><div><strong>C · Inbox</strong>Needs A + B</div><div><strong>E continues</strong>In parallel</div></div>
<svg viewBox="0 0 300 36" preserveAspectRatio="none" aria-hidden="true"><path d="M50 0V18H250V0 M150 0V36"/></svg>
<div><strong>Final QA on the target branch</strong>After C, D and E are integrated</div>
</div>
</figure>

| Event | Eligible work |
| --- | --- |
| Design awaits your response | B and E continue. C and D wait. |
| You request changes | A resumes. Approval of an older version does not cover its replacement. |
| You accept the new design | D starts. C still needs B to merge. |
| B merges | C becomes eligible when capacity permits. |
| C, D and E are integrated | The coordinator exercises the whole workflow on the target. |

All blocking conditions must hold. Advisory review stays visible while work proceeds. Distinguish an available result (`ready`), acceptance (`done`), a merged PR (`merged`), verified integration (`integrated`) and a named signal (`signal:NAME`). Decisions and independent verdicts each have a scope. An open PR alone grants no approval.

Reject cycles and identify the path involved. Replaying an event after restart should find existing work. When the spec changes, describe the change, assess affected results and reopen only the relevant branches of the plan. Preserve valid evidence and approvals.

## Capacity and provider limits

Kiros defaults to two owner slots and one reserved independent-review slot per project. Change the allocation in **Settings**. Eligible work queues while the slots are full. The provider selection stays with the request or approved plan.

Provider availability is currently unknown to Kiros. It holds unattended launches without a confirmed no-overage safeguard, even when a slot is free. An explicit grant can authorize the selected launch. Kiros has no billing controls or automatic fallback provider.

## Recover a session

Read `initiative.events` after the last cursor. The assigned coordinator calls `initiative.advance` to reconcile eligible assignments. Use **Start or resume coordinator** to reconnect. For a runtime switch on one objective, use the [handoff procedure](coordination.md).

[Initiatives and plan revisions](initiatives.md) · [Dependencies and decisions](dependencies.md)
