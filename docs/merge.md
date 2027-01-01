# Automatic merge rules

Open the Web review or run `kiros review ID` to see whether the PR qualifies for automatic merge and why. A single change that requires human review sets the decision for the whole PR.

## Configure this clone

1. Open **Workspace tools → Settings → Edit merge rules**. New clones start in **Observation** mode with **Eligible changes** set to **None**.
2. Select **New tests and exact renames** to evaluate PRs that contain either or both. Keep **Observation** to record attempts without merging.
3. Add files or directories under **Human review paths** to require review even for those changes. Use exact repository paths such as `tests/orders.test.ts` or `tests/orders/`.
4. Check the saved rules with `kiros risk-policy show`. Choose **Automatic merge** only when you want Kiros to act on an authorized merge request.

After an upgrade, Kiros keeps the mode and human review paths. Tests and exact renames stay eligible only if the previous policy allowed them. Exceptions for edits to static text no longer apply. Check the [independent review settings](reviews.md) too.

## Check a PR

New JavaScript and TypeScript tests need a `.test` or `.spec` suffix before the extension. A PR can add a test such as `tests/cart.test.ts`, rename `docs/cart.md` to `docs/basket.md` without changing the contents, or do both. Source files must keep their directory and extension. Kiros checks both names of a rename.

Adding a change to `src/cart.ts` requires human review. So do sensitive paths such as `tests/auth.test.ts`, copies, deletions, binary changes, and diffs Kiros cannot verify. Changes to existing tests, including renames, require human review.

[Save the HTML review and proof](cli.md#check-merge-eligibility). Resolve required reviews and wait for GitHub checks. The PR must be ready and up to date. Branch protections still apply.

Run `kiros merge ID PR METHOD` with the objective ID, GitHub PR number, and an allowed method (`merge`, `squash`, or `rebase`). Check the result with `kiros merge-history ID`. A merged PR can release a `merged` dependency. [Final QA](qa.md) still needs evidence on the target.

[Merge policy and requests](api.md#configure-the-merge-policy)
