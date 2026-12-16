---
title: Discover Kiros
hide:
  - navigation
  - toc
---

<div class="discovery">
<section class="discovery-hero" aria-labelledby="kiros-documentation">
  <div class="discovery-intro">
    <p class="discovery-kicker"><span aria-hidden="true"></span> Kiros · A local software factory</p>
    <h1 id="kiros-documentation">Run agents with <em>your rules.</em></h1>
    <p class="discovery-lede">Running eight coding agents in parallel is easy. Getting them to ship the way you would takes work.</p>
    <p>Kiros gives Claude Code and Codex a common way to plan, work and hand over changes. It keeps Git worktrees, decisions and verified results together so you can see what’s ready and what still needs you.</p>
    <div class="discovery-actions">
      <a class="discovery-primary" href="./get-started/">Get started <span aria-hidden="true">↗</span></a>
      <a href="./how-it-works/">Read the docs <span aria-hidden="true">↓</span></a>
    </div>
  </div>
  <figure class="discovery-example">
    <figcaption class="discovery-example-title">Example objective <code>csv-export</code></figcaption>
    <p class="discovery-request">Fix the CSV export that crashes on an empty list.</p>
    <ol>
      <li><span>Playbook</span><strong>Reproduce with an empty list</strong></li>
      <li><span>Worktree</span><strong>Fix and add a regression test</strong></li>
      <li><span>Verification</span><strong>Run project checks on the commit</strong></li>
      <li><span>Delivery</span><strong>Review the evidence and draft PR</strong></li>
    </ol>
  </figure>
</section>
<section class="discovery-work" aria-labelledby="work-with-kiros">
  <h2 id="work-with-kiros">Work with Kiros</h2>
  <div class="discovery-grid">
    <section>
      <h3>Give agents the same way to work</h3>
      <p>Keep repository instructions, test commands and local setup guides in one place. Claude and Codex can use the same implementation playbooks. The router adapts <a href="https://github.com/cursor/plugins/tree/398a4386fc824cb5e5aa538b156fccc93c73857a/pstack">Pstack</a> to the task, from reproducing a bug to planning several deliveries.</p>
      <a href="./playbooks/">Pick a workflow <span aria-hidden="true">↗</span></a>
    </section>
    <section>
      <h3>Coordinate work without merging it early</h3>
      <p>Give each objective its own owner and checkout. Link work that depends on a decision, a verified result or a merged PR. If an API contract needs approval, the migration can keep moving while the client waits.</p>
      <a href="./coordination/#wait-for-a-prerequisite">Set dependencies <span aria-hidden="true">↗</span></a>
    </section>
    <section>
      <h3>Review what the agent actually ran</h3>
      <p>Kiros runs your checks in a fresh checkout of the committed result. Review the patch, check output and any screenshots together. Set when an independent reviewer is required, then choose when to accept the result and publish or merge the PR under your policy.</p>
      <a href="./orchestration/#4-determine-the-necessary-review">Set review gates <span aria-hidden="true">↗</span></a>
    </section>
    <section>
      <h3>Fix problems that keep coming back</h3>
      <p>When two objectives hit the same setup problem under the same playbook, Kiros can suggest a practice. You decide whether to adopt it. Later objectives inherit the rule, and recurrence metrics show whether the problem still comes up.</p>
      <a href="./examples/#improve-a-playbook">See how practices improve <span aria-hidden="true">↗</span></a>
    </section>
  </div>
</section>
<section class="practice-demo" aria-labelledby="practice-title">
  <div>
    <p class="discovery-kicker">Interactive example · bug-fix</p>
    <h2 id="practice-title">What does the next agent know?</h2>
    <p>Claude Code spends ten minutes working out how to seed the test data for a CSV export. A week later, Codex hits the same snag on a PDF export. Both agents report the same setup issue under the same playbook.</p>
    <p>Kiros puts one suggestion in your Inbox. Try both choices here. Once you adopt a practice, <code>kiros improvements</code> shows how often the issue comes back on comparable work.</p>
  </div>
  <div class="practice-flow">
    <div class="practice-pair">
      <div>Claude Code<small>CSV export</small></div>
      <div>Codex<small>PDF export</small></div>
    </div>
    <div class="practice-note"><strong>Inbox · Suggested practice</strong>“Run <code>bun run seed:exports</code> before testing exports in this project.”</div>
    <fieldset>
      <legend>Your choice in this demo</legend>
      <label><input type="radio" name="practice" checked> Adopt privately</label>
      <label><input type="radio" name="practice"> Decline</label>
      <div class="practice-result" aria-live="polite">
        <strong>Next objective · Excel export</strong>
        <span>The new agent starts with the setup command in its instructions. Work already in progress keeps its original instructions.</span>
        <span>The guidance stays as it was. The new agent still has to find the setup command.</span>
      </div>
    </fieldset>
  </div>
</section>
<section class="discovery-next" aria-labelledby="start-with-a-project">
  <div>
    <h2 id="start-with-a-project">Start with a project</h2>
    <p>Use the CLI, browser or local API in a Git repository. Try a read-only report before asking Kiros to coordinate a larger change.</p>
  </div>
  <a class="discovery-primary" href="./get-started/">Install Kiros <span aria-hidden="true">↗</span></a>
</section>
</div>
