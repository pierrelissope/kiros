# How Kiros works

You clear the reports filter. Half the list is still gone. Ask your agent to bring back every report you’re allowed to see and keep the old saved-filter links working. Here’s where that request goes.

| Step | What you can see |
| --- | --- |
| **Submit** | The agent writes down what to fix, what counts as done, and what needs to keep working. You get an objective ID you can come back to. |
| **Choose a playbook** | The agent picks a pinned playbook from the repo’s catalog. The run shows which one it picked and why. |
| **Run** | A worker takes the job and checks out the pinned starting commit in a separate workspace. It hands the agent the objective, playbook, and bindings, then reports the resulting candidate back to Kiros. |
| **Verify** | The checks run against that exact candidate. Link a check to a criterion so the review shows what it proves. Your project can require an independent verifier or protected CI. |
| **Review and ship** | See what you asked for, what the worker found, and what still needs proof. Kiros checks the delivery rules and records where the approved patch, draft PR, or release went. If the starting commit already meets the criteria and the worker verifies them, the review can show you the existing fix. |

You can pick the work back up from another session because the registry keeps the objective, run, leases, evidence, and receipts. The repo profile picks the available routes and checks. The worker runs them, and the delivery rules decide where the result can go. [Terminal commands](operation.md#dispatch-and-inspect) · [Project policy and checks](setup-and-playbooks.md#profile-resolution)

## Where pstack fits

Kiros uses pinned pstack playbook files as instructions. Its installed catalog lists the routes with runtime bindings. Today the worker passes the procedure to the coding runtime as part of its brief. Availability of pstack role delegation and helper skills depends on the runtime. [Playbook configuration](setup-and-playbooks.md#pack-lock-and-runtime-binding)

## Where improvements go

Same thing broke again? File a friction report with the objective and the evidence. Put a product regression in a test. Fix repeat startup trouble in the repo’s execution setup. If agents keep doing the steps in the wrong order, fix the playbook. Give the improvement its own objective and compare the results before making it the team’s default. [Improvement examples](../examples/intake/README.md) · [Evaluation examples](../examples/campaign/README.md)

## Try it in a repository

[Install Kiros](installation.md), then [ship your first patch](getting-started.md) and follow the same steps on a change you can verify.
