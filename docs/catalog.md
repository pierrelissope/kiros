# Playbook catalog

Check your installed set with `kiros playbook`. Use `kiros playbook feature` to locate a file. The three Kiros roles require an assignment. A playbook cannot authorize a merge on its own.

| Playbook | Purpose |
| --- | --- |
| `kiros-triage` | Assess a request and record the evidence |
| `kiros-coordinator` | Track the plan through final QA |
| `kiros-review` | Assess an assigned result independently |
| `feature` | Deliver a change against acceptance criteria |
| `bug-fix` | Reproduce a defect and verify its fix |
| `investigation` | Answer a question in read-only mode |
| `prototype` | Test a design with a disposable experiment |
| `multi-phase-plan` | Plan several deliveries and dependencies |
| `refactoring` | Change structure while preserving behavior |
| `perf-issue` | Measure the bottleneck and verify the gain |
| `visual-parity` | Compare rendering with a fixed reference |
| `runtime-forensics` | Diagnose a live process |
| `trace-forensics` | Analyze a captured trace |
| `eval` | Design and run an evaluation |
| `hillclimb` | Run experiments against a metric |
| `authoring-a-skill` | Create or update a skill |
| `autonomous-run` | Define and pursue an explicit exit condition |
| `autopilot-full` | Coordinate PR owners through delivery |
| `autopilot-stack` | Prepare a stack of PRs without merging |
| `opening-a-pr` | Prepare a pull request |
| `babysit` | Track checks and outstanding reviews |
| `shipping` | Verify the sequence of PRs before integration |
| `pause-safely` | Save a checkpoint for the next session |
| `session-pickup` | Resume from the prior session’s evidence |
| `worktree-cleanup` | Audit worktrees and simulator resources |

[Routing and Poteto Mode](workflows.md) · [Pull requests, risk and automatic merge](merge.md)
