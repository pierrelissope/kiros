# How Kiros works

Suppose you ask your agent to fix a reports filter. Clearing it should restore every report you're allowed to see, and old saved-filter links should keep working.

| Step | What you can see |
| --- | --- |
| **Submit** | The agent records a scoped objective with acceptance criteria and behavior to preserve. You get a durable objective ID. |
| **Choose a playbook** | The agent reads the repository's playbook catalog and selects the pinned procedure that fits the request. The run records the choice and its reason. |
| **Run** | A worker claims the run and creates a separate Git checkout at the pinned base. The coding runtime gets the objective, playbook and bindings. It publishes the resulting candidate back to Kiros. |
| **Verify** | Configured checks produce observations tied to the candidate. A check must be linked to a criterion for the review to count it as evidence for that criterion. A project can require an independent verifier or protected CI. |
| **Review and ship** | The review shows the intended behavior, findings, available artifacts and missing proof. Kiros evaluates the requested action, then records where the approved patch, draft PR or release went. If the admitted base already meets the criteria and the worker verifies them, the review can identify the existing fix. |

Your coding terminal is the interface. The registry holds objectives, runs, leases, evidence and receipts so a different session can resume work. The repository profile decides which routes and checks are available. The worker runs the task and checks. The delivery policy decides whether the requested destination is eligible. [Terminal commands](operation.md#dispatch-and-inspect) · [Project policy and checks](setup-and-playbooks.md#profile-resolution)

## Where pstack fits

Kiros uses pinned pstack playbook files as instructions. Its installed catalog lists the routes with runtime bindings. Today the worker passes the procedure to the coding runtime as part of its brief. Availability of pstack role delegation and helper skills depends on the runtime. [Playbook configuration](setup-and-playbooks.md#pack-lock-and-runtime-binding)

## Where improvements go

When the same failure repeats, file a friction report with the affected objective and evidence. A product regression belongs in a project check or test. Repeated startup problems belong in the repository's execution setup. A repeated mistake in the order of work belongs in the playbook. Promote a change to the shared factory through a separate objective and compare its results before making it the default. [Improvement examples](../examples/intake/README.md) · [Evaluation examples](../examples/campaign/README.md)

## Try it in a repository

[Install Kiros](installation.md), then [ship your first patch](getting-started.md) and follow the same steps on a change you can verify.
