# Review artifacts and follow-ups

Read the HTML artifact and open the action you need. Private questions, correction drafts, and acceptance each apply to the selected review version.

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

- Select text and choose **Comment**, or open a figure and use its comment action. **Ask privately** opens the conversation with the quoted passage. Sending a question uses the owner's private fork and leaves any pending decision open. Choose the quote to return to the passage.
- Use **Add to change draft** to copy a quote and your note into **Request changes**. You can do this without a connected agent. Choose **Save draft** to keep it or **Submit feedback** to request a correction for the selected review.
- In **Request changes**, start with **Requested changes** and attach files there. Expand **Answered questions and future work** for optional fields, or **Organize notes** to sort notes privately with a connected owner. The draft stays in place when you close the panel or switch actions.
- Choose **Mark as done** and confirm the review number shown in the dialog. Pull request publication and merge are separate actions.
- Open **More** for **Standalone HTML**, **Download HTML**, and independent review when it does not need immediate attention. The HTML export excludes private feedback. Use **Review version** to revisit earlier results.

Set the independent review policy in **Settings**. The reviewer inspects the exact commit in an isolated worktree. A blocking finding sends an authorized correction to the owner. The new result gets a fresh verdict.

If a reviewer or a correction is waiting for permission, use its launch action. Record your ruling on any disputed finding. Human acceptance applies to the latest eligible result.

## Follow up on a review

Run `kiros follow-up ID NUMBER "Show that B still works after removing A"` with the saved review number shown by `kiros review ID`. Kiros retains the request, review and checkout.

For each new follow-up, Kiros invokes `$poteto-mode` in Codex or `/poteto-mode` in Claude Code with the request, review reference and previous playbook name. The router can choose the previous playbook again. The objective stays in `routing` until the owner records the selected playbook for this review with `objective.plan`. If the skill is unavailable, the follow-up remains blocked.

Repeating the same request for the same review reuses the dispatch.

For `pending`, retry after restoring runtime access. For `unconfirmed`, inspect the terminal before using a handoff to recover. The next delivery names the review it answers. Use `kiros review ID NUMBER` to read the earlier version.

[Independent reviews and arbitration](reviews.md)
