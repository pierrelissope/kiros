# Decisions and approvals

Use a decision when the work needs an answer. Use `kiros context ID "…"` for information the owner should read without pausing.

| Scope | How to release it |
| --- | --- |
| Step | Resolve the question in Inbox. Dependent steps still check their other prerequisites. |
| Objective | Resolve the blocking decision. Downstream objectives recheck the result. |
| Initiative | Approve the exact plan revision. Owner, reviewer and QA permissions are separate. |
| Delivery | Accept the current eligible review. PR merge policy still applies. |

## Decide from the inbox

`kiros inbox` shows pending items in registered repositories for your local account, even outside a repository. The agent first inspects the code and runs available tests. When it needs human judgment, it records the question, investigation and recommendation. In an active chat it relays the same reference. Reply through the agent in chat or use the CLI.

| Action | Command |
| --- | --- |
| Answer and release the affected steps | `kiros -C REPO_PATH answer REF "your answer"` |
| Reject and keep them blocked | `kiros reject REF "reason"` |
| Reopen a rejected or expired question | `kiros renew REF REVISION` |
| Answer the new revision | `kiros answer REF "choice" NEW_REVISION` |

Workers read new context and answers at checkpoints.

If the listed choices do not fit, use `kiros answer REF "Use JSON for new exports" --custom`. Kiros records your words as the decision. Read the answer with `kiros show ID`. To add background while leaving the decision open, use `kiros context ID "Older clients read CSV"`. The decision stays in the inbox.

When you answer, Kiros saves the decision and notifies the Codex or Claude session it launched for that objective. An owner that has ended its turn receives a prompt to read the outcome and resume eligible steps. A rejection keeps the affected work blocked. An independently opened session can use `kiros wait ID` and then `kiros show ID` to read the answer.

In `.kiros/factory.json`, `"autoDecide": ["format"]` allows a routine recommendation in the `format` category. Critical questions always require a person, including categories `authorization`, `destructive` and `security`. Notes appear in the inbox by default without blocking work. Additional context goes to the workers. Pass `--notify` to show it in the inbox as well.

[Dependencies and decisions](dependencies.md) · [Triage and playbook routing](routing.md)
