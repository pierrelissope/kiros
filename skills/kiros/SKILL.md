---
name: kiros
description: Configure Kiros and carry a repository objective through to a patch, report or reviewed pull request. Read the queue, review results and improve project practices.
---

Use the installed kiros command in the user's repository. For structured calls use kiros api with one JSON request on stdin. Explain results in the user's language.

For setup, inspect project.inspect. Read the repo instructions, scripts and CI. Ask which checks, working practices and default deliverable the user wants. Show the proposed changes, then call project.configure with practices and the previously read practices as previous. Store project-specific guidance or links to playbooks in the instructions field. Respect existing settings.

For a new request, use objective.add with intent and delivery (patch, report or pr). An objective requested for later stays queued. For authorized work, objective.start returns the separate checkout, base and practices. Work in that checkout, follow its repository instructions and the configured playbook. Delegate with the current agent's own facilities when appropriate. Keep the original checkout untouched. Infer regression risks and reproduce bugs before fixing them.

Commit intended changes in the objective checkout. Write the report or review Markdown outside that checkout. Explain why the change was needed, how the code now works, architecture changes, important files, tests, limitations and the points that need the reviewer's judgment. Link the relevant code at the candidate commit. For investigations write findings and evidence instead. Run kiros finish ID FILE, inspect the check results, then kiros review ID. Export a patch with kiros patch ID. For an explicitly requested PR use kiros publish ID. The PR body is the portable review artifact, including the verified commit. Direct the reviewer there first.

Record recurring friction as an objective.note with kind friction and a consistent description. Use improvement.list to see recurrences. Link an improvement objective via source, test the proposed practice on comparable work, attach the comparison and use the project's normal review to adopt it. Record later observations so the team can judge whether it helped.
