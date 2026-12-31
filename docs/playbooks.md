# Playbooks and practices

A playbook gives Claude Code and Codex the same starting point for a type of work. For a bug, both agents should reproduce the failure on the affected surface and rerun that exact check after the fix. The steps they take to find the cause can differ.

Kiros adapts [Pstack](https://github.com/cursor/plugins/tree/398a4386fc824cb5e5aa538b156fccc93c73857a/pstack) for local objectives. The agent follows the playbook. Kiros records the plan, runs the checks you configure and keeps the evidence for review.

## How a worker picks a playbook

<figure class="doc-flow">
<figcaption>From a shared method to a specific plan</figcaption>
<ol>
  <li><strong>Route</strong><span>The owner reads the objective and invokes <code>poteto-mode</code>.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Plan</strong><span>The owner records the playbook and turns it into steps with prerequisites.</span><span class="flow-arrow" aria-hidden="true">→</span></li>
  <li><strong>Verify</strong><span>Each completed step has evidence. Project checks run against the delivery commit.</span></li>
</ol>
</figure>

| Outcome | Playbook | What to look for in review |
| --- | --- | --- |
| Explain a behavior | `investigation` | Evidence for the conclusion and what remains uncertain |
| Try an interaction | `prototype` | A working experiment and what it tells you |
| Fix a regression | `bug-fix` | The same reproduction before and after the change |
| Ship a feature | `feature` | Acceptance criteria, work split and integration checks |
| Plan several deliveries | `multi-phase-plan` | Scope, dependencies and approval points for each phase |

The router also handles explicit Kiros roles. A triage agent reads `kiros-triage`, a coordinator reads `kiros-coordinator`, and an independent reviewer reads `kiros-review`. Each works against its assigned record. See [how requests become objectives](orchestration.md).

### Inspect the installed version

```sh
kiros playbook
kiros playbook feature
kiros show ID
```

The first command lists the catalog. The second prints the path to the exact instructions on your machine. Replace `ID` with an objective from `kiros list` to see which playbook the owner selected.

**Handoff.** A new worker resumes the recorded plan. Switching runtimes keeps the objective, worktree and checkpoints together.

**Follow-up.** The owner reads the saved review and routes the new request again. A request to explain a design choice can take a different path from the feature that prompted it.

## Share the bug-fix method

Run interactive `kiros setup` in Git mode and accept the offer to create
`.kiros/playbooks/bug-fix.md`. You can also opt in with
`kiros setup --share-bug-fix`. Setup copies the bundled method and preserves
any existing file. Review and commit the guide to share it.

Edit this file in Git or in **Project rules → Markdown guides** in Kiros Web.
Both edit the same file in their current checkout. Commit an edit and bring it
into the checkout where you want to use it.

| Where you work | How to use the method |
| --- | --- |
| Kiros objective | Route normally, then read the file printed by `kiros playbook bug-fix`. |
| Claude Code or Codex without Kiros | From the project checkout, ask the agent to read `.kiros/playbooks/bug-fix.md` and follow it for the specific bug. |

`kiros playbook bug-fix` prints the path to the project guide when a regular,
unignored file exists at that location. Otherwise it prints the bundled path.
The path identifies which source you are reading. The same rule applies from
subdirectories. Other playbooks and Kiros role workflows use their bundled
versions.

The guide contains the method. Keep executable reproductions and checks in
the project's scripts or test suite. Kiros keeps the objective plan, evidence,
and review. Keep personal rules in Private practices.

## Where a change belongs

| What you want to keep | Where it goes |
| --- | --- |
| A detail for the current task | `kiros context ID "…"` |
| A personal preference for this clone | Private practices in Settings |
| A project convention or a required test command | Project instructions or checks in `.kiros/factory.json` |
| A setup recipe for other workers | Link the guide from `.kiros/README.md` |

Commit the project files in Git mode to share them across clones. [Project memory](how-it-works.md) explains when Kiros captures each version.

## Check whether a practice helps

Agents can report a recurring obstacle with a category, a stable cause and a proposed practice. When two different objectives with the same initial playbook report the same issue, Kiros can group the evidence into one Inbox proposal.

Review the affected objectives. Adopt a personal rule in this clone, take a team change through project review, or decline the suggestion. Adopting guidance leaves the bundled playbook intact.

Run `kiros improvements` to compare recurrence before and after adoption. Check the sample size first. Zero repeats across ten comparable objectives is useful evidence. Zero comparable objectives means you’re still waiting for a signal.

[How Kiros counts comparable work](examples.md#improve-a-playbook)
