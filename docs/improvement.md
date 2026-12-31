# Friction reports and improvement proposals

<figure class="doc-flow">
<figcaption>From a repeated problem to a practice</figcaption>
<ol>
<li><strong>Report</strong><span>Stable cause and suggested fix</span><span class="flow-arrow" aria-hidden="true">→</span></li>
<li><strong>Group</strong><span>Two distinct objectives</span><span class="flow-arrow" aria-hidden="true">→</span></li>
<li><strong>Decide</strong><span>Private, shared or declined</span><span class="flow-arrow" aria-hidden="true">→</span></li>
<li><strong>Measure</strong><span>Comparable objectives</span></li>
</ol>
</figure>

## Look up previous causes

Ask your agent to “Use Kiros to review recurring setup problems. Show me which objectives were affected and how to verify a fix.” The agent can inspect the evidence without creating an objective or changing project practices.

Before reporting a problem, look for an existing cause ID in this repository.

```sh
echo '{"method":"improvement.causes"}' | kiros api
```

The first report is already visible. A repeated report with the same ID on the same objective adds no row. Use `kiros show ID` to check the original evidence. The practice is a suggestion, even if several agents proposed it.

For example, a test runner may reject a path under `.git` or fail because a dependency is missing. Both can prevent tests from starting. Reuse a cause ID only when the evidence points to the same failure. Looking up causes leaves existing IDs and Inbox entries unchanged.

## Report a problem

Use the same cause ID whenever the same fixture is missing. Describe what failed and propose a reusable check.

```sh
kiros note ID "Missing export fixture" --kind friction --category setup --cause missing-export-fixture --practice "Check the export fixture before testing CSV"
kiros friction
```

With the API, use `objective.note` with `kind` set to `friction`. Three retries on one objective count once. If no proposal appears in Inbox, compare the cause and initial playbook on distinct objectives.

## Check whether a practice helps

Agents can report a recurring obstacle with a category, a stable cause and a proposed practice. When two different objectives with the same initial playbook report the same issue, Kiros can group the evidence into one Inbox proposal.

Review the affected objectives. Adopt a personal rule in this clone, take a team change through project review, or decline the suggestion. Adopting guidance leaves the bundled playbook intact.

Run `kiros improvements` to compare recurrence before and after adoption. Check the sample size first. Zero repeats across ten comparable objectives is useful evidence. Zero comparable objectives means you’re still waiting for a signal.

[How Kiros counts comparable work](examples.md#improve-a-playbook)

[Playbooks and practices](playbooks.md) · [Examples](examples.md)
