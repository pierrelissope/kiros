# Dependencies and decisions

Choose the evidence the next objective actually needs. Conditions accumulate. The owner can start when every prerequisite holds and a slot and launch permission are available.

<figure class="doc-flow">
<figcaption>Five objectives, three paths to final QA</figcaption>
<div class="dependency-map">
<div><div><strong>A · Design</strong>Human approval</div><div><strong>B · API</strong>PR merged</div><div><strong>E · Migration</strong>Independent</div></div>
<svg viewBox="0 0 300 36" preserveAspectRatio="none" aria-hidden="true"><path d="M50 0V36 M50 0V15H130V36 M150 0V19H170V36 M250 0V36"/></svg>
<div><div><strong>D · Preferences</strong>Needs A</div><div><strong>C · Inbox</strong>Needs A + B</div><div><strong>E continues</strong>In parallel</div></div>
<svg viewBox="0 0 300 36" preserveAspectRatio="none" aria-hidden="true"><path d="M50 0V18H250V0 M150 0V36"/></svg>
<div><strong>Final QA on the target branch</strong>After C, D and E are integrated</div>
</div>
</figure>

## Which condition should I use?

| Flag | Required evidence |
| --- | --- |
| `--after A` | A has a verified result ready for review or already accepted. |
| `--done A` | The result was accepted. |
| `--merged A` | GitHub reports the latest linked PR as merged. |
| `--integrated A` | The verified commit is in the history of the candidate starting point. |
| `--signal A contract` | A producer recorded the named fact and its evidence. |

The first four require a current review and any mandatory independent verdict. For ready, done and integrated, the upstream checkout must still match its verified commit. A signal can arrive before delivery. A pending upstream decision can still block it.

## Wait for design acceptance and an API merge

```sh
kiros add "Build the UI" --id ui --done design --merged api
kiros wait ui
```

Use `kiros depend ui --done design --merged api` to **replace** the full list before work starts. Starting rechecks the conditions and saves the evidence. A squash merge can satisfy `--merged` while the original commit is absent from the target. For `--integrated`, verify the result in that history.

For a human choice, scope the decision to the affected step. Dependent steps wait while independent ones continue. Adding context leaves the question open. Answer in the [Inbox](web.md).

[Commands and signals](coordination.md) · [Review gates](reviews.md)

## Edit and troubleshoot

In Web, open a queued objective and select **Add prerequisite**. In the [API](api.md), read `objective.get` and pass the current `gate.waitsFor` as `previous` to `objective.dependencies`. For `ui` the replacement `waitsFor` is shown below.

```json
[{"id":"design","when":"done"},{"id":"api","when":"merged"}]
```

Cycles are rejected. Once the objective starts or emits a signal, its dependencies are fixed. A failed check leaves result gates waiting. A stopped producer blocks result gates too. A named signal already recorded can still count if no decision is pending. Inspect `kiros show ui` before changing the plan. Starting records the proofs used at that point. A later change upstream does not undo that start.
