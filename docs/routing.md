# Triage and playbook routing

In **New objective**, describe the outcome, constraints and decisions already made. Attach the spec if you have one. The triage agent checks the repository and current work before proposing a route.

<figure class="doc-flow">
<figcaption>Triage routes by finding</figcaption>
<dl class="route-tree">
<div><dt>Working feature</dt><dd>Show how to use it <code>available</code></dd></div>
<div><dt>Work already underway</dt><dd>Link the existing objective <code>existing</code></dd></div>
<div><dt>Bug unconfirmed</dt><dd>Document attempts and gaps <code>unreproduced</code></dd></div>
<div><dt>Bug confirmed</dt><dd>Queue a fix with a regression check <code>reproduced</code></dd></div>
<div><dt>Open product question</dt><dd>Ask the operator, then resume triage <code>decision</code></dd></div>
<div><dt>Technical unknown</dt><dd>Test the idea, then resume triage <code>prototype</code></dd></div>
<div><dt>One deliverable unit</dt><dd>Queue one objective <code>objective</code></dd></div>
<div><dt>Several independent outcomes</dt><dd>Propose a plan for approval <code>initiative</code></dd></div>
</dl>
</figure>

## Keep the decisions separate

| Question | Who answers | What changes |
| --- | --- | --- |
| Is there work to do? | `kiros-triage` | Evidence can resolve the request, point to existing work or identify missing information. |
| How many outcomes need acceptance? | Triage agent, then you for an initiative | One owner can plan many steps. Multiple independently reviewable outcomes can share a plan. |
| How should an owner execute? | The owner using `poteto-mode` | The selected playbook sets the method and evidence for this objective. |

Use `investigation` to explain behavior, `prototype` to test an idea and `bug-fix` for a reproducible defect. A `feature` can include a migration, UI changes and tests in one delivery. The output of `multi-phase-plan` is a plan. Starting its objectives requires a separate approval.

## Control the start

**Start work automatically after triage** is on by default for eligible single objectives. Turn it off to inspect the evidence first. **Advanced options → Direct objective** skips request triage when you already know the unit of work.

A new follow-up can change the playbook. A runtime handoff continues the current work from its checkpoint.

[Playbooks](playbooks.md) · [Approve an initiative](initiatives.md) · [Change owners](coordination.md)

## Inspect a route

Read `request.get` for the revision, rationale and evidence. Only `objective` and `reproduced` can go through `request.admit`. A prototype proposal still needs a decision on the experiment. [API](api.md#orchestration)


## Diagnose duplicate notifications

To investigate duplicate alerts, replay an event, compare identifiers and record the version. Check both the server event stream and the behavior of two open tabs. If the attempts fail, keep the report *unreproduced* and ask for the missing sequence. If a fix exists on the default branch, check whether it reached the installed version.

A missing product decision can affect just one part of the work. How long to retain read alerts should have little bearing on reproducing duplicates.
