# Review artifacts and follow-ups

Read the full-width HTML artifact from top to bottom. Open a conversation as needed. Asking about a pending decision leaves it open. Dictate or type several notes as you read. Edit the summary, move optional suggestions out of scope and submit requested changes together. Visual annotations remain optional.

<figure class="doc-flow">
<figcaption>Three review versions preserve the evidence</figcaption>
<ol>
  <li><strong>Review 1</strong><span>Duplicate reproduced. The list also clips at mobile width.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Review 2</strong><span>Duplicate fixed. A new capture still shows clipping.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Review 3</strong><span>Desktop and mobile verified. The accepted version and its predecessors stay readable.</span></li>
</ol>
</figure>

Keep each version fully readable. A change summary collects responses, differences and new evidence. Share a standalone version with the PR, including demonstrations, technical choices, risks and limits. Exclude drafts, private conversations and private practices. Keep the PR description useful even without access to the artifact.

## Review a result and request changes

Open **Read with feedback** or **Review result and feedback**.

- **Conversation** opens a private chat with the owner’s context. Asking a question leaves the decision pending.
- **Organize notes** uses a read-only fork to sort your notes into three editable fields. Save a draft and refine it before the single submission. Only submitted change requests enter the correction workflow.
- **Download HTML** exports the review without private feedback. Earlier versions remain available in Kiros.

Set the independent review policy in **Settings**. The reviewer inspects the exact commit in an isolated worktree. A blocking finding sends an authorized correction to the owner. The new result gets a fresh verdict.

If a reviewer or a correction is waiting for permission, use its launch action. Record your ruling on any disputed finding. Human acceptance applies to the latest eligible result.

## Follow up on a review

Run `kiros follow-up ID NUMBER "Show that B still works after removing A"` with the saved review number shown by `kiros review ID`. Kiros retains the request, review and checkout.

For each new follow-up, Kiros invokes `$poteto-mode` in Codex or `/poteto-mode` in Claude Code with the request, review reference and previous playbook name. The router can choose the previous playbook again. The objective stays in `routing` until the owner records the selected playbook for this review with `objective.plan`. If the skill is unavailable, the follow-up remains blocked.

Repeating the same request for the same review reuses the dispatch.

For `pending`, retry after restoring runtime access. For `unconfirmed`, inspect the terminal before using a handoff to recover. The next delivery names the review it answers. Use `kiros review ID NUMBER` to read the earlier version.

[Independent reviews and arbitration](reviews.md)
