---
name: kiros-work
description: Use Kiros to shape, dispatch, follow and deliver a repository objective or record an improvement. Use when the user requests durable work through a configured Kiros factory.
---

Resolve the active repository and the capabilities advertised by the Kiros control plane. Use the versioned RPC contract via the installed CLI. Display records in the user's language. Keep objective IDs, check IDs, evidence and command identifiers stable.

For exploration, answer or help shape the request in the conversation. When the user requests execution, summarize the objective, scope, acceptance criteria, behavior to preserve and authorized destination. Submit through `objective.submit`, then dispatch with `run.start`. Preserve the source-to-request mapping and the idempotency key for each operation. Recover prior receipts on retry. An incoming channel event needs its configured intake grant.

Before dispatch, run `kiros playbooks` (add `--runtime RUNTIME` when selecting a different runtime). Use the ready routes in that catalog and the pinned pstack routing guidance it returns. Match the user's meaning in any language, the expected deliverable, and its evidence. An observable regression needs a reproducer and a fix. New behavior needs a feature slice. Slow behavior needs a baseline measurement. A structural change should preserve behavior. An uncertain cause needs an investigation. When the request is to plan several dependent changes, use the planning route in investigation mode and ask for a separate implementation dispatch after the plan. Use a project-specific route when its purpose fits. If the intended outcome is ambiguous, ask a focused question or dispatch a scoped investigation when authorized.

Pass the selected ID as `kiros start OBJECTIVE_ID --playbook PACK/EXPORT --playbook-reason 'Brief reason grounded in the request'`, or supply the same fields as `playbook` and `playbook_reason` to `run.start`. Report a relevant blocked route and its reason. Preserve the resolved intent, selected route and reason on retries. Local dispatch retains a Git ref. If the calling sandbox blocks that write, use its normal per-command approval flow. If approval is unavailable, show the selected route and exact start command so an authorized operator can dispatch it.

For an agreed plan with several dependent units in one delivery, use `kiros start OBJECTIVE_ID --units units.json`. Supply the unit ID, title, kind, prerequisites, criterion IDs and required capabilities for each unit. Keep separate destinations in separate objectives or a campaign. Check that the caller has planning authority before including a graph.

After dispatch, confirm which authorized worker can claim the run. Use the existing worker when available, or run `kiros worker once --runtime RUNTIME` for an installed, authorized local runtime. Report a precise blocker if a worker or model session is unavailable. Follow the run with `kiros review RUN_ID`.

Under an assigned run, load the pinned playbook and use the registered workspace and capabilities. Capture actual observations from the relevant surface. Attach evidence to the exact subject. For a reproducible defect, show that the test fails for the expected reason on the baseline and passes on the candidate. A missing dependency or ambiguous product choice becomes a decision or a scoped blocker with an owner and a next action.

Before a delivery or approval, display the proposed action, target, exact candidate, relevant evidence and current authority. Submit the action through the delivery service using the authorized identity. Use `kiros patch RUN_ID --preview` for a patch or `kiros ship RUN_ID ACTION --preview` for a draft PR, merge, deployment or rollback. Pass the approved decision IDs on execution and read the observed receipt before reporting shipment. A request to review evidence alone authorizes inspection.

Return the achieved destination, durable objective reference and any remaining decision. Record recurring friction with a cause and permitted audience. Turning a friction into a shared default goes through a separate improvement objective and the project's normal approval path.
