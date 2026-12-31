# Examples

These commands cover three delivery modes you can try in a configured Git repository. The final example shows how an obstacle becomes a proposed practice.

## Deliver a report from the terminal

In a configured Git project, queue and start an investigation. Replace `ID` in the following commands with the ID printed by `add`.

```sh
kiros add "Which commit did this investigation start from?" report
kiros start ID
```

Enter the checkout path printed by `start`. The report below records the actual subject and hash. A report can finish at its starting commit.

```sh
report=$(mktemp)
git log -1 --format='Investigation baseline: %s (%H)' > "$report"
kiros finish ID "$report"
kiros review ID
```

Read the report and its checks. If you accept the result, replace `REVIEW` with the number under **Verification** in the preceding output.

```sh
kiros complete ID REVIEW
kiros show ID
```

The first line now says `done` and the notes record the accepted review number. Open **Objectives → Completed** in `kiros web` to find the same report. If you need a change later, **Request follow-up** on that review reopens the objective. [Review commands](cli.md)

## Deliver a PR and a benchmark

Ask “Speed up exports and give me a before-and-after benchmark.” The agent plans `["pr","report"]`. It saves both in one review and publishes the draft PR after the checks pass. To run the same steps yourself, use these commands.

```sh
kiros finish ID review.md --as pr --report benchmark.md
kiros review ID
kiros publish ID
```

The saved review includes the contents of `benchmark.md`. The last command opens the draft PR with that review as its description.

## Deliver a fix

> Use Kiros to fix the empty export. Deliver a patch only and explain the edge case.

After the agent finishes, `kiros patch ID > export.patch` writes a Git patch.

## Improve a playbook

<figure class="doc-flow">
<figcaption>A missing export fixture becomes a project practice</figcaption>
<ol>
  <li><strong>Track the cause</strong><span>Use missing-export-fixture on the affected objectives.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Review the proposal</strong><span>Compare the two occurrences. Adopt privately or for the project, or decline.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Apply on future work</strong><span>New objectives capture the guidance at start.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Measure recurrence</strong><span>Compare objectives using the same initial playbook before and after adoption.</span></li>
</ol>
</figure>

While fixing exports, a worker discovers a missing fixture. It reports category `setup`, cause `missing-export-fixture` and a proposed practice on its decision or friction note. When a second distinct objective with the same initial playbook encounters it, the inbox gets one proposal with references to both objectives. Mandatory approvals stay with their decision maker.

`kiros improvements` shows affected objectives divided by comparable objectives observed so far, including work in progress. Retries count once. For a private or project practice, the post-adoption sample includes new objectives with that initial playbook that received the guidance at start. For an integrated code fix, run `kiros applied REF COMMIT` with its full hash. The post-fix sample then includes new objectives whose baseline contains that commit. An empty sample is displayed explicitly.

For a working example of a tool outside the CLI, [build a queue viewer](build.md).
