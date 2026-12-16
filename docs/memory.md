# Project memory and private instructions

`.kiros/README.md` is the index the owner reads while framing an objective. Each entry answers a concrete question. For example, a project with existing guides might use:

```markdown
- [Start an isolated database for this worktree](../docs/local-db.md)
- [Create a test account](../docs/test-data.md)
- [Verify the sign-in flow](../tests/e2e/README.md)
```

Already have a setup skill? Link directly to its `SKILL.md`. The owner reads the relevant guides and passes their paths to delegated workers. Claude and Codex share the same index on handoff.

| Mode | What the worktree gets |
| --- | --- |
| Git | Guides from the starting commit |
| Local | A copy of regular files and directories under `.kiros/` at first start. The verification checkout gets its own copy of the same snapshot. |

Edits apply to future starts. An active objective keeps its version across handoffs. Only Kiros-created worktrees get the local copy. A plain `git worktree add` checks out tracked files.

For a temporary detail like the dev server port for one objective, use `kiros context ID "…"`.

## Where a change belongs

| What you want to keep | Where it goes |
| --- | --- |
| A detail for the current task | `kiros context ID "…"` |
| A personal preference for this clone | Private practices in Settings |
| A project convention or a required test command | Project instructions or checks in `.kiros/factory.json` |
| A setup recipe for other workers | Link the guide from `.kiros/README.md` |

Commit the project files in Git mode to share them across clones. [Project memory](how-it-works.md) explains when Kiros captures each version.

## Check the scope

Run `kiros private-practice list` in the intended clone. To edit a private instruction, read its current revision first. Shared practices go through project review. Inspect the active objective’s recorded practices before relying on a recent change.

[Friction reports and improvement proposals](improvement.md) · [Local API](api.md)
