---
name: kiros-setup
description: Install, inspect or update Kiros in a software repository. Use when a maintainer wants the repository to accept Kiros objectives or change its delivery profile.
---

Find the Git root. Check `kiros version --json` and the selected repository binding. If Kiros is absent, use the distribution's installation instructions or report the missing binary and supported platform. A generated profile needs a compatible engine.

Run `kiros setup plan --json`. Show the intended file changes, detected build and verification commands with their source, meaningful unknowns and destination of run data. Ask for the decisions the repository cannot supply, especially where work stops, who may approve it and where improvements belong. Use the user's existing instructions as input. Rerun planning with the resolved choices and present the effective plan.

Apply the authorized plan by digest. Inspect individual readiness results from `kiros doctor --json`. Offer an isolated exercise of the capability needed for the user's first task. Explain any missing prerequisite and which work can start. Return the repository binding, active runtime, delivery ceiling and smallest usable next action. Changes to live provider permissions use the provider's own authorization path.
