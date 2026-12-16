# Routing and Poteto Mode

Request triage handles the scope. Inside an objective, the owner invokes `poteto-mode` and records a plan. If the router is unavailable or you selected a different workflow, the owner documents the reason. Use `kiros playbook NAME` to locate the installed instructions.

| Situation | Workflow and outcome |
| --- | --- |
| Understand behavior | `investigation` produces an evidence-based answer. |
| Compare interactions | `prototype` tests a hypothesis with a disposable experiment. |
| Fix or build | `bug-fix` or `feature` verifies the change on the affected surface. |
| Prepare several deliveries | `multi-phase-plan` stops after planning. Execution requires approval. |
| Cross-cutting work without a suitable workflow | `figure-it-out` defines verifiable phases for the problem. |
| Follow a PR | `babysit` follows checks and review threads. Merge policy applies separately. |

## A feature with multiple steps

To add a “Pending decisions” filter, the owner traces data flow, selects a model and identifies prerequisites, independent work, shared writes and the smallest useful breakdown. Once the contract is settled, the owner can delegate separate parts. Concurrent changes to shared state require explicit coordination.

<figure class="doc-flow">
<figcaption>Within one objective, agree on the contract before work splits</figcaption>
<ol>
  <li><strong>Agree on the filter</strong><span>Trace the data and define which decisions count as pending.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Work in parallel</strong><span>API: filter decisions and test the query. Web: manage the selection and render the list.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Test together</strong><span>Check the empty state and resolution from another tab.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Deliver</strong><span>Save the review and evidence for the combined commit.</span></li>
</ol>
</figure>

Test an empty list, a pending decision and resolution from another tab. The filter should update while other alerts remain accessible. Prepare small verifiable commits. A runtime handoff resumes the saved plan. A new request on a saved review goes through routing again.

## Bug fix

> Use Kiros to fix the empty export. Deliver a patch only and explain the edge case.

After the agent finishes, `kiros patch ID > export.patch` writes a Git patch.

## Investigation or prototype?

For an investigation, save the environment, reproduction attempts and remaining uncertainty. For a prototype, agree on the question and what observation will settle it. Decide separately whether to implement the experiment in production.

## Multi-phase planning

List outcomes, shared files, base branches, dependencies and the acceptance check for each phase. Review the proposed graph before launching owners. A plan with many steps and a single acceptance point can stay in one objective.

[Triage and playbook routing](routing.md) · [Objectives, workers and steps](objectives.md) · [Initiatives and plan revisions](initiatives.md) · [Project memory and private instructions](memory.md)
