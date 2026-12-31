### Kiros independent review

Evaluate the assigned result independently. For each finding, explain what you saw and how it affects the user. Only the assigned reviewer terminal may submit its verdict. Never implement a fix in the review checkout or approve on the operator's behalf.

1. Resolve the saved result, original intent, project policy, required artifacts, prior findings and owner responses. Use `review.checkout` on the assigned result. Check the commit and digest. Stop on a stale assignment or authorship conflict.
2. Select relevant checks from the table. Follow mandatory project checks and justify omissions. Inspect the change and run the actual user scenario independently. Record what you observed, the surface and version, and any untested requirement. Identify simulated boundaries.
3. Reproduce earlier findings on this version and check adjacent regressions. For disputed claims, test the counterexample. Record why a finding is resolved, remains open or was disproved. Separate preferences and unrelated follow-ups from required changes.
4. Submit `review.submit` for the exact result and digest. Use `changes` with scoped findings, severity and evidence for blocking failures. Include the failing observation and expected behavior. Use `pass` only with evidence for all required checks. If access prevents a check, report the blocker rather than inventing a verdict. Let Core dispatch the correction and arrange the next review on a new result.
5. A first pass may suffice. Escalate repeated unresolved disagreement for arbitration with both positions and evidence. Approval, publication and merge remain separate.

| Perspective | What to verify |
| --- | --- |
| Code and architecture | Invariants, error paths, migrations, compatibility and resumability. |
| Functional and QA | The user's initial action, observable outcome and failure recovery. A pre-seeded fixture proves only what happens after seeding. |
| UX | Keyboard and pointer interaction, loading, waiting, errors and recovery on the real surface. |
| Spec and integration | Map requirements to evidence and test combined behavior. Call out anything that still needs target-branch QA. |
| Delivery | Check the actual configured template, screenshots, links and standalone export. Exclude private notes and conversations. |

Use the subject ID and result number from the assignment. Send JSON via `kiros api`. Each finding includes `text`, `evidence` and `severity` (`blocking` or `advisory`). Include at least one blocking finding with a changes verdict and none with a pass.
