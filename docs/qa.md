# Final QA on the target branch

<figure class="doc-flow">
<figcaption>Final QA closes the initiative on evidence from the target</figcaption>
<ol>
  <li><strong>Pin the target</strong><span>Record the branch and exact commit containing the required results.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Run the authorized checks</strong><span>Exercise the combined scenarios and the original acceptance criteria.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Close or correct</strong><span>Close on a documented pass. Fix, integrate and retest a failure. Leave QA open if evidence is missing.</span></li>
</ol>
</figure>

For duplicate alerts, test the combined behavior on the target commit. Emit an alert twice, confirm one entry, answer the linked decision and reconnect. Check that the migration preserves deduplication. Record the branch, commit, expected and observed behavior, and any unverified conditions.

## Verify the target branch

1. Read the project checks, each objective’s commands and the combined scenario before authorizing them for this revision. Missing criteria, edited commands or a new plan revision pause QA.
2. Confirm that the reviewed commits appear in the local target branch’s history. If a squash merge replaced a commit, verify a result that’s in that history.
3. Select **Verify target commit** or let the authorized coordinator run the checks. Kiros records the exact commit, expected outcome and observed result.

Open **Target QA history** to inspect the scenarios and **Checks and output** for command results. If a preparation command failed, skipped scenarios and checks show **Not run** with the blocking command. Fix preparation and run verification again. If a scenario ran and failed, request a focused correction, integrate the fix and verify again.

## Trace a failed check

Read `initiative.qaStatus` for the attempt and target commit. Link `initiative.correct` to that attempt and the affected member. Once the correction is integrated, check the target again with `initiative.qa`. A green check in one owner’s worktree covers only that objective.

[Initiatives and plan revisions](initiatives.md) · [Coordinator and parallel execution](coordinator.md)
