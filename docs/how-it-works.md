# How it works

Think of an objective as an order for a piece of work. It describes the outcome and the delivery you want. Your agent does the work. Kiros keeps the queue, the checkout and the evidence that lets someone else review the result.

## Follow one objective

| When | What happens |
| --- | --- |
| Queue | The CLI or agent records the request in local SQLite. Another session can pick it up later. |
| Start | Kiros captures the current Git commit and project practices, then opens a separate worktree. Your agent edits there and decides how to use your playbooks or subagents. |
| Finish | The agent commits its changes and writes the review or report. Kiros checks the commit in a fresh checkout and saves the patch, Markdown and check output together. A failed check leaves the objective in `needs_attention`. |
| Review | Read the saved version. For a PR, its description carries the review and the verified commit. After a revision, finish again to record fresh evidence before updating the draft. |

## Where to customize it

Commit `.kiros/factory.json` with your code. For a Bun project with a lockfile and a test script, it might contain:

```json
{
  "delivery": "pr",
  "checks": ["bun install --frozen-lockfile", "bun run test"],
  "instructions": "Follow docs/review.md. Explain changes to the export format."
}
```

Checks run in order with the local user's permissions. Include dependency setup when a clean checkout needs it. The agent infers regression risks from the requested change and project practices. New objectives capture those practices when they start.

## Where the state lives

The CLI, skill and optional socket server call the same core. The core stores the queue, result versions and notes in SQLite under the Git common directory's `kiros-core/` folder. This state is shared by worktrees on that machine. Git distributes the practices to other clones. [Build on the API](build-on-the-api.md)
