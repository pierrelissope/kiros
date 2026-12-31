# Pull requests, risk and automatic merge

Review approval, PR status and merge eligibility answer different questions.

## Configure this clone

Open **Workspace tools → Settings → Edit pull request risk policy**. A new clone starts in **Observation** mode with **Eligible risk levels** set to **None**. To test the policy, select **Levels 1–2** and keep **Observation**. Check the saved settings with `kiros risk-policy show`.

Choose **Automatic merge** to let Kiros merge eligible changes. The setting alone does not trigger a merge. After verification, the agent or operator runs `kiros merge ID PR METHOD` with the objective ID, GitHub PR number and a supported method (`merge`, `squash` or `rebase`). The PR must be ready for review, up to date and passing checks. Use `kiros merge-history ID` to see the outcome. [Prepare the review and proof](cli.md#route-prs-by-risk)

## Check a PR

1. Read `result.get`. Check the saved base and head, risk level, reasons and disposition. If classification fails, inspect the diff manually.
2. Check `project.riskPolicy`. The default clone policy uses `observe` with `mergeBelow: null`. A threshold of 3 admits levels 1 and 2 only, subject to disabled levels and mandatory human checks.
3. Check GitHub status. Eligibility still requires a merge request through `result.merge` and GitHub checks. If the branch changed, compare the current head with the saved result before retrying.

A merged PR can release a `merged` dependency. Final QA still needs evidence on the target. [Risk policy and merge request](api.md#configure-the-risk-policy)

[Independent reviews and arbitration](reviews.md) · [Final QA on the target branch](qa.md)
