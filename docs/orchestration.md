# From request to delivery

Use this guide to route requests, coordinate separate objectives and verify the combined change on the target branch. The diagrams show the decisions agents and operators make along the way. For the controls in the current release, jump to [Use this workflow](#use-this-workflow).

## 1. Qualify the request before coding

Check whether the issue exists and capture missing evidence before assigning work.

[Triage and playbook routing](routing.md)

## 2. Choose the unit of work

Choose steps for a single outcome or an initiative for separate deliveries.

[Objectives, workers and steps](objectives.md)

### A feature with multiple steps

[Routing and Poteto Mode](workflows.md)

## 3. Coordinate objectives

Release independent work while the remaining assignments wait for proofs.

[Coordinator and parallel execution](coordinator.md)

### When multiple conditions must hold

[Dependencies and decisions](dependencies.md)

## 4. Determine the necessary review

Choose the review criteria and decide which verdicts block delivery.

[Independent reviews and arbitration](reviews.md)

## 5. Correct, arbitrate and version results

Keep feedback attached to the reviewed version. Recheck corrections.

[Review artifacts and follow-ups](artifacts.md)

### Read and respond at your own pace

[Review artifacts and follow-ups](artifacts.md)

## 6. Manage capacity and learn

Check available slots and record recurring problems.

[Friction reports and improvement proposals](improvement.md)

## 7. Prove the combined delivery

Run the approved scenario on the integrated target commit.

[Final QA on the target branch](qa.md)

## Use this workflow

Update the installed Kiros CLI used by Herdr before enabling the new roles. Serving Web from a checkout does not update the command in existing worker terminals. The CLI must resolve `kiros playbook kiros-triage`, `kiros-coordinator`, and `kiros-review` from the same release as Web.

### Submit a request

[Triage and playbook routing](routing.md)

### Approve the plan and start agents

[Initiatives and plan revisions](initiatives.md)

### Review a result and request changes

[Review artifacts and follow-ups](artifacts.md)

### Verify the target branch

[Final QA on the target branch](qa.md)

### Use private attachments

[Use private attachments](attachments.md)
