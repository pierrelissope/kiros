<span id="kiros-documentation"></span>

# From objectives to verified software

Kiros is an open-source **software factory** that runs locally with Claude Code and Codex. Give it several objectives. Come back to make decisions, inspect what changed and ask for corrections without managing each agent session.

[Set up Kiros in your repository →](get-started.md)

<span id="work-with-kiros"></span>

## Follow one objective

> Fix the CSV export that crashes when a filter returns no orders. Show me what the downloaded file contains.

<figure class="doc-flow">
<figcaption>An example of a decision and two deliveries</figcaption>
<ol>
  <li><strong>Decision</strong><span>You choose to keep the column headers when there are no orders.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>First review</strong><span>The empty file has headers. You ask to see an export with one order too.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Second review</strong><span>You compare both files, inspect the checks and accept this version.</span></li>
</ol>
</figure>

In Kiros Web, choose **New objective**. [Triage](routing.md) can surface an existing solution, start an investigation or propose work. For a single [objective](objectives.md), one agent owns the plan and works in a separate Git checkout.

Answer a question in the [Inbox](web.md) or ask the agent for context before deciding. If the result needs more work, send a [follow-up](artifacts.md) on the latest review. Both versions stay available.

## What does Kiros verify?

For each delivery, Kiros checks out the commit in a fresh worktree, runs the checks you configured and saves their output alongside the report and patch. Include any dependency setup the checks need. If a check fails, inspect the output to see what happened.

For the export, a passing build tells you the code compiled. A test that reads the downloaded CSV can also show whether it contains the expected headers. Choose [project checks](get-started.md#configure-your-project) that cover the behavior you rely on.

Use **Mark as done** to accept the latest eligible version. [Publishing and merging a PR](merge.md) are separate decisions. For higher-risk work, configure an [independent review](reviews.md) of the commit.

## Run several objectives together

When a request needs several deliveries, approve an [initiative](initiatives.md). For example, an API change and a data migration can proceed in parallel while the UI waits for the API. A [coordinator](coordinator.md) tracks dependencies and arranges a final check on the target branch.

The [plan and decisions](coordination.md) stay with each objective, even if you switch between Claude Code and Codex.

<span id="practice-title"></span>

## Share what works

Keep test instructions and [project practices](memory.md) in Git or in your clone. [Playbooks](playbooks.md) guide agents through common tasks. When a problem keeps coming up, review the [proposed improvement](improvement.md) and decide who should use it.

<span id="start-with-a-project"></span>

[Try your first report](get-started.md#get-your-first-result) · [Use the CLI](cli.md) · [Build on the local API](build.md)
