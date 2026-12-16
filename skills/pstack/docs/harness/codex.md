# pstack in Codex

For an assigned Kiros role, follow the role table in the bundled poteto-mode skill. Load the named playbook from the CLI even when the invocation arrives as plain text. Use the assigned terminal and recorded role on pickup. Only Core may dispatch other Kiros roles.

Use the shared playbook and the runtime mappings below. The user’s request, workspace
rules and session permissions take precedence over a playbook’s defaults.

- **Skill names.** Locate an explicit invocation with `kiros skill NAME`. To follow a linked
  pstack skill during a run, read its real `skills/<name>/SKILL.md` in this
  installation. Use the same rule for its relative references.
- **Planning and questions.** Use the session's plan and question tools where
  available. Use a short checklist or plain question when those tools are absent.
- **Delegation.** Use the available Codex subagent tool when delegation is allowed.
  Send the goal, scope, files, evidence expected, and the absolute path to the
  shared pstack instructions. For `poteto-agent`, include
  `skills/poteto-mode/worker.md` and the entry skill. For `comment-sicko`,
  use the body of `agents/comment-sicko.md` as review guidance. Apply workspace
  rules for worktrees, Herdr and concurrent edits. A read-only brief should
  explicitly forbid file changes. When delegation is unavailable or disallowed,
  perform the checks locally and report any independent review that remains.
- **Models and effort.** Use the parent model by default. Choose a model or
  effort only when requested and supported by the active tool's schema. Cursor
  slugs and Claude aliases are examples of role intent. Keep that intent, and
  report actual models used in review panels. A second agent on the same model
  provides another pass. A cross-vendor judgment requires an available second vendor.
- **Tools and state.** Use the session's filesystem and search tools or shell
  commands, and its GitHub tools or `gh` for authorized forge operations. For
  transcript-based workflows, use context and history accessible in this session
  and supported local session tooling. Report unavailable history and avoid
  guessing at its location or format.
- **Cursor features.** For cloud workers, Bugbot activation, Custom Modes,
  `/loop`, or Cursor Automations, use an equivalent only if available and
  authorized. GitHub Bugbot comments can be triaged as ordinary review threads.
  Report a skipped feature when it affects the requested result.
- **Setup.** This port uses Codex's session model and available reasoning
  settings. `$setup-pstack` explains that mapping in Codex. The per-role
  Claude configuration remains available in Claude Code.
