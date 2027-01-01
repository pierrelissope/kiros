# Independent reviews and arbitration

By default, initiative members require independent review. To include every PR, choose **Always require review** under **Settings → Edit independent review → Pull requests**. If the previous policy had a PR threshold, Kiros now requires independent review for every PR. **No additional requirement** leaves the initiative rule in place. Merge eligibility never waives a required review.

Use `review.status` for a specific result. The assigned reviewer checks the saved commit in an isolated worktree. A verdict includes its result number, digest and evidence. A missing required verdict holds dependent work.

## Review loop and arbitration

<figure class="doc-flow">
<figcaption>Each fix gets a fresh verdict</figcaption>
<div class="verdict-map">
<div><strong>Independent review</strong>Inspect the exact commit and its checks</div>
<svg viewBox="0 0 300 36" preserveAspectRatio="none" aria-hidden="true"><path d="M150 0V18 M75 36V18H225V36"/></svg>
<div><div><strong>Blocking issue</strong>The owner fixes the issue and submits a new version.</div><div><strong>Passed</strong>Request human approval if required by the project.</div></div>
<span>Review again</span>
</div>
</figure>

Record each finding’s author, severity, evidence, affected revision, response and disposition. Recheck fixes and regressions. One passing round suffices. Approval applies to the reviewed content.

| Situation | Next action |
| --- | --- |
| Confirmed blocker | Fix and supply a verification scenario. |
| Factual challenge | The owner supplies counterevidence. The reviewer confirms or withdraws the finding with reasons. |
| Persistent disagreement | Seek an independent opinion or coordinator arbitration. Reserve product decisions for the operator. |
| Preference outside project rules | Treat as a suggestion. |
| Out of scope | Offer a linked follow-up without silently expanding the delivery. |
| No progress or budget exhausted | Pause affected work. Present attempts, conflicting evidence and the decision needed. |

Use `review.respond` for the owner’s evidence and `review.arbitrate` for the operator’s ruling. Record the correction scope with `review.correct`. If launch permission was missing, use `review.resume` once authorized. Inspect each round in `review.list`.

## Choose review criteria

The project sets checks according to risk. During framing, identify the evidence, reviewer and blocking conditions. Adapt this example policy to the project. Mandatory project rules take precedence.

| Change | Verification | Human involvement |
| --- | --- | --- |
| Typo | Proofread and build docs | Optional if project policy allows |
| Localized defect | Reproduction, regression test and fix review | When uncertainty or risk warrants it |
| New interaction | Real workflow, accessibility and UX | Approve before releasing dependent work when required |
| Runtime change | Architecture, interruption recovery, Claude and Codex compatibility | Before sensitive choices covered by policy |
| Multiple objectives | Spec coverage and combined integration | At agreed milestones and for product arbitration |

Several checks can share one review round.

| Perspective | Question |
| --- | --- |
| Code | Is the change correct and maintainable? |
| Architecture | Does it respect existing boundaries and contracts? |
| Functional | Does the user get the intended outcome? |
| QA | Can someone reproduce that outcome in the intended environment? |
| UX | Is the interaction understandable, including failure states? |
| Spec | Does every requirement have evidence? |
| Integration | Do the objectives work together on the target? |
| Delivery | Was the actual HTML template used and do screenshots support the claims? |

Skipping optional human review grants no additional merge permission. If a required independent reviewer is unavailable, show why work is waiting.

[Dependencies and decisions](dependencies.md) · [Final QA on the target branch](qa.md)
