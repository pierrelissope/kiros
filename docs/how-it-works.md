# How it works

An objective records the outcome, any prerequisites and the deliverables you want. Its owner plans the work in a separate Git worktree. Kiros keeps the queue, the plan and the evidence tied to each saved result.

## Follow one objective

<figure class="doc-flow">
<figcaption>An objective keeps its history across review rounds</figcaption>
<ol>
  <li><strong>Queue</strong><span>Record the outcome and requested deliverables.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Work</strong><span>Start from a recorded commit and practices in a separate worktree.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Verify</strong><span>Run checks on the committed candidate and save the review.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Accept or revise</strong><span>Accept the exact review, or send feedback to start another round.</span></li>
</ol>
</figure>

| When | What happens |
| --- | --- |
| Queue | The CLI or agent records the request in local SQLite. Another session can pick it up later. |
| Start | Kiros captures the current Git commit and project practices, then opens a separate worktree. Your agent edits there and decides how to use your playbooks or subagents. |
| Finish | The agent commits its changes and writes the review or report. Kiros checks the commit in a fresh checkout and saves the patch, Markdown and check output together. A failed check leaves the objective in `needs_attention`. |
| Review | Read the saved version. For a PR, its description carries the review and the verified commit. After a revision, finish again to record fresh evidence before updating the draft. |
| Accept | After reading the latest passing review, run `kiros complete ID REVIEW` to mark the objective `done`. A follow-up on that review reopens the objective. |

## Where to customize it

Edit the practices in `.kiros/factory.json`. For a Bun project with a lockfile and a test script, it might contain:

```json
{
  "checks": ["bun install --frozen-lockfile", "bun run test"],
  "instructions": "Follow docs/review.md. Explain changes to the export format."
}
```

Checks run in order with the local user's permissions. Include dependency setup when a clean checkout needs it. The agent infers regression risks from the requested change and project practices. New objectives capture those practices when they start. Use private practices for rules you want applied in this clone. Manage those rules in Settings or with `kiros private-practice list`. [Choose where to keep a rule](playbooks.md#where-a-change-belongs)

## Repository memory

`.kiros/README.md` is the index the owner reads while framing an objective. Each entry answers a concrete question. For example, a project with existing guides might use:

```markdown
- [Start an isolated database for this worktree](../docs/local-db.md)
- [Create a test account](../docs/test-data.md)
- [Verify the sign-in flow](../tests/e2e/README.md)
```

If the repository already has a skill for preparing test data, link directly to its `SKILL.md`. The owner reads the relevant guides and passes their paths to delegated workers. On handoff, Claude and Codex share the index in the objective checkout. In Git mode, the worktree gets the guides from its starting commit. In local mode, Kiros copies the regular files and directories under `.kiros/` at the first start. The objective and its verification checkout each receive a separate copy of that snapshot. Edits in the project apply to future starts. An existing objective keeps its own files across handoffs. This applies to worktrees created by Kiros. A plain `git worktree add` only checks out tracked files. For a temporary detail such as the port assigned to one objective, use `kiros context ID "…"`.

## Where the state lives

The CLI, skill and optional socket server call the same core. The core stores the queue, result versions and notes in SQLite under the Git common directory's `kiros-core/` folder. Worktrees of the same clone share this state. A separate clone starts with its own queue. A worktree separates Git files, while the agent still has the operating-system permissions of the process that launched it. In Git mode, committing the practices makes them available to other clones. [Build on the API](build.md)
