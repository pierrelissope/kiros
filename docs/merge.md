# Pull requests, risk and automatic merge

Review approval, PR status and merge eligibility answer different questions.

1. Read `result.get`. Check the saved base and head, risk level, reasons and disposition. If classification fails, inspect the diff manually.
2. Check `project.riskPolicy`. The default clone policy uses `observe` with `mergeBelow: null`. A threshold of 3 admits levels 1 and 2 only, subject to disabled levels and mandatory human checks.
3. Check GitHub status. Eligibility still requires a merge request through `result.merge` and GitHub checks. If the branch changed, compare the current head with the saved result before retrying.

A merged PR can release a `merged` dependency. Final QA still needs evidence on the target. [Risk policy and merge request](api.md#configure-the-risk-policy)

[Independent reviews and arbitration](reviews.md) · [Final QA on the target branch](qa.md)
