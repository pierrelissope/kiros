# Objectives, workers and steps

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

## Workers and subagents

The owner plans the objective and decides when to delegate. A worker is a linked session. A subagent can verify one step without creating another objective. Use separate objectives when you want independent acceptance, worktrees or delivery schedules.

Kiros creates new objective and reviewer worktrees under `$XDG_STATE_HOME/kiros/worktrees`, or `~/.local/state/kiros/worktrees` by default. Each clone has its own directory. Existing worktrees resume in place. Use `git worktree list` to see the registered paths.

Run `kiros show ID` to inspect the plan. Link an existing Herdr terminal with `kiros attach ID NAME herdr TERMINAL`. This registers a session. The owner still coordinates edits.

## Steps and execution plans

<figure class="doc-flow">
<figcaption>Within one objective, agree on the contract before work splits</figcaption>
<ol>
  <li><strong>Agree on the filter</strong><span>Trace the data and define which decisions count as pending.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Work in parallel</strong><span>API: filter decisions and test the query. Web: manage the selection and render the list.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Test together</strong><span>Check the empty state and resolution from another tab.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Deliver</strong><span>Save the review and evidence for the combined commit.</span></li>
</ol>
</figure>

During framing, `kiros show ID` shows `framing` and the selected playbook as soon as the owner records it. The owner publishes a short title with the first steps. The queue shows that title alongside progress. Open the objective to read the full request. A back-office objective might look like this during execution.

```text
Playbook: feature · 1/4 steps
  [done] contract · Define routes · Schema reviewed
  [blocked] routes · Implement routes · decision …
  [running] types · Generate client types
  [blocked] tests · Test permissions · needs routes · decision …
```

The role question holds `routes` and its dependent `tests`. The worker generating types can continue. Answering the inbox releases that decision. Tests become available once the routes are done. `kiros list` summarizes progress across objectives. A running session can use `kiros wait ID routes` to wait for this specific step.

The owner can refine the plan as it learns. Completed steps retain their evidence through handoffs.

[Dependencies and decisions](dependencies.md) · [Coordinate an objective](coordination.md)
