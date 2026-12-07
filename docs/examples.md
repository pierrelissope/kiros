# Examples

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

## Deliver a fix

> Use Kiros to fix the empty export. Deliver a patch and explain the edge case.

After the agent finishes, `kiros patch ID > export.patch` writes a Git patch. To request a draft PR instead, say so when creating the objective. Start from a named branch with a GitHub origin, Git push access and an authenticated `gh`. Read the review in the PR description before opening the diff.

## Improve a playbook

Suppose two export fixes both missed an empty-input fixture. Ask the agent to record a friction note with the same description on each objective. The API's `improvement.list` groups them. Queue a linked objective to try a fixture, compare the next export fix with the earlier results, and review the practice change in Git. [API reference](api.md)

For a working example of a tool outside the CLI, [build a queue viewer](build-on-the-api.md).
