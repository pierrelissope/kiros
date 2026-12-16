---
title: Discover Kiros
---

# Run agents with *your rules.* { #kiros-documentation }

Running eight coding agents in parallel is easy. Getting them to ship the way you would takes work.

Kiros gives Claude Code and Codex a common way to plan, work and hand over changes. It keeps Git worktrees, decisions and verified results together so you can see what’s ready and what still needs you. [How Kiros works](how-it-works.md)

## Example objective

Say you ask Kiros to fix the CSV export that crashes on an empty list. Here’s what happens on the `csv-export` objective.

1. Follow the playbook to reproduce the crash with an empty list.
2. Fix the export and add a regression test in the objective’s worktree.
3. Run the project checks on the commit.
4. Review the evidence and draft PR.

## Work with Kiros { #work-with-kiros }

### Give agents the same way to work

Keep repository instructions, test commands and local setup guides in one place. Claude and Codex can use the same implementation playbooks. The router adapts [Pstack](https://github.com/cursor/plugins/tree/398a4386fc824cb5e5aa538b156fccc93c73857a/pstack) to the task, from reproducing a bug to planning several deliveries. [Pick a workflow](playbooks.md)

### Coordinate work without merging it early

Give each objective its own owner and checkout. Link work that depends on a decision, a verified result or a merged PR. If an API contract needs approval, the migration can keep moving while the client waits. [Set dependencies](coordination.md#wait-for-a-prerequisite)

### Review what the agent actually ran

Kiros runs your checks in a fresh checkout of the committed result. Review the patch, check output and any screenshots together. Set when an independent reviewer is required, then choose when to accept the result and publish or merge the PR under your policy. [Set review gates](orchestration.md#4-determine-the-necessary-review)

### Fix problems that keep coming back

When two objectives hit the same setup problem under the same playbook, Kiros can suggest a practice. Later objectives inherit the rule if you adopt it. [See how practices improve](examples.md#improve-a-playbook)

## What does the next agent know? { #practice-title }

Claude Code spends ten minutes working out how to seed the test data for a CSV export. A week later, Codex hits the same snag on a PDF export. Both agents report the same setup issue under the `bug-fix` playbook.

Kiros puts one suggestion in your Inbox. “Run `bun run seed:exports` before testing exports in this project.”

| Your choice | What happens on the next objective, an Excel export |
| --- | --- |
| Adopt privately | The new agent starts with the setup command in its instructions. Work already in progress keeps its original instructions. |
| Decline | The guidance stays as it was. The new agent still has to find the setup command. |

After you adopt a practice, `kiros improvements` shows how often the issue comes back on comparable work.

## Start with a project { #start-with-a-project }

Use the CLI, browser or local API in a Git repository. The [Get started guide](get-started.md) walks you through installation and a read-only report.
