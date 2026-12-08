### Opening a PR

Invoked at the end of every other playbook.

For a Kiros objective, follow the Kiros skill's delivery instructions. Save the review with `objective.finish`. After the checks pass, call `result.publish` if the operator requested a PR as a deliverable or explicitly in prose, or otherwise authorized publication. A PR request from the operator is sufficient. Keep agent-suggested PRs and casual mentions local unless the operator authorizes publication. End this playbook here for Kiros objectives.

For other work, check the delivery instructions for the artifact and run `git remote -v` in its repository before using a forge tool.

- If the instructions specify local Git delivery, follow them after verification. For a documented fast-forward, verify the target ref contains the delivered commit. Record the commit and target ref as evidence.
- If the instructions specify installation as a local skill or other local artifact, verify the active path and record it as evidence. Follow the scope and authorization rules for that path.
- If a forge is required and you cannot resolve or access it, report the access blocker through the run's decision channel. If there is no remote and no documented delivery path, resolve the destination through that channel before attempting delivery.

For forge-backed delivery, continue below.

Work from a git worktree off trunk, and keep unrelated work out of it. Rebase into small, landable commits. Run `/deslop` from `cursor-team-kit` over the diff before commit.

Title: `type(scope): subject`, naming a real symbol when one carries the change. Body: a one-minute briefing under 40 lines with these `##` headings in order, dropping empty ones: `## Why`, `## What changed`, `## Scope`, `## Tradeoffs` (only rejected alternatives a reviewer would otherwise ask about), `## Blast Radius`, `## Verification`.

Stack follow-ups by base branch. Open PRs ready, through the run's PR tool with `draft: false`. Without one, use `gh pr create` without `--draft`, or `origin pr create --status open` when Origin's CLI resolves the repository. Opening a PR does not start a babysit.
