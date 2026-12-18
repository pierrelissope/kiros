# Kiros

Kiros is an open-source building block for your **software factory**. It runs locally on your Git repositories with Claude Code and Codex.

Give your agents a shared way to implement features, coordinate parallel work across Git worktrees and review each delivery against your project’s checks. When the same issue keeps coming up, turn the fix into a practice that future agents can reuse.

[Get started](docs/get-started.md) · [Documentation](https://pierrelissope.github.io/kiros/) · [Documentation en français](https://pierrelissope.github.io/kiros/fr/) · [CLI](docs/cli.md) · [API](docs/api.md)

## From request to delivery

Submit a bug report, a feature request or a finished spec. [Triage](docs/routing.md) checks what already exists, gathers evidence and proposes how to organize the work.

```mermaid
flowchart TD
    R[Request] --> T[Triage]
    T -->|Already solved| E[Show the solution]
    T -->|One result| O[Objective]
    T -->|Several results| I[Initiative]
    I -->|You approve the plan| C[Coordinator]
    C --> A[API objective]
    C --> B[Migration objective]
    A -->|PR merged| U[UI objective]
    B --> Q[Final QA on the target branch]
    A --> Q
    U --> Q
    style T fill:#dbeafe,color:#1e40af
    style C fill:#ede9fe,color:#5b21b6
    style Q fill:#dcfce7,color:#166534
```

Each [objective](docs/objectives.md) has an owner, a worktree and an execution plan. One objective can have many steps. Use an [initiative](docs/initiatives.md) when you need to review several results independently and verify that they work together.

In the example above, the API and migration can start together. The UI waits for the API merge. You can [combine prerequisites](docs/dependencies.md) to also require an accepted design, a verified commit on the target branch or a custom signal. The coordinator runs [final QA](docs/qa.md) on the integrated result.

## Use the same playbooks across runtimes

Kiros adapts [Pstack](skills/pstack) for local development. The owner uses [Poteto Mode](docs/workflows.md) to select a playbook for a feature, bug fix, investigation or prototype. You define the repository conventions, test commands and delivery requirements.

- **Switch runtimes.** [Hand off from Claude to Codex](docs/coordination.md) with the same worktree, plan, decisions and checkpoint.
- **Automate reviews.** Configure [independent reviews](docs/reviews.md) for initiatives or by PR risk. Reviewers check a specific commit. Corrections get a fresh verdict, and earlier [review artifacts](docs/artifacts.md) stay available.
- **Improve your practices.** When two objectives using the same initial playbook report the same friction, Kiros can propose a rule. Adopt it privately or take it through team review. Run `kiros improvements` to [measure recurrence](docs/improvement.md).

[Browse the playbook catalog](docs/catalog.md) · [Configure project memory](docs/memory.md) · [Set merge policy](docs/merge.md)

- **Set up a project.** Let the Kiros skill propose checks and practices for your repository. Choose whether to share them in Git or keep them in this clone. [Configure your project](docs/get-started.md#configure-your-project)
- **Choose the interface.** The CLI, agent skill and your own clients share one local API. A dashboard can read the same queue your agent uses. [Build a queue viewer](docs/build.md)
- **Improve a practice.** Record recurring problems on objectives, try a change to the playbook, then compare the results before adopting it [Examples](docs/examples.md)

## Get started

You’ll need macOS or Linux, Git, Bun and a repository with at least one commit. Run these commands from that repository.

```sh
bun add --global github:pierrelissope/kiros
kiros install-skills
kiros setup
kiros web
```

Open the local address printed by `kiros web`. Choose **New request**, describe the outcome and select Claude or Codex. You can paste screenshots directly into the request.

To have Kiros launch agents, install [Herdr Core](https://herdr.dev/core/) and sign in to your chosen agent CLI. If you already have an agent open, you can [use Kiros without Herdr](docs/get-started.md#install-kiros).

> [!IMPORTANT]
> Kiros launches owners with runtime command confirmations disabled. Codex also runs without its sandbox. A Git worktree separates Git changes but does not restrict system access. Use an isolated environment to limit agent access.

## Work from Web, the terminal or your own tools

| Interface | What you can do |
| --- | --- |
| [Web](docs/web.md) | Track objectives, open live terminals, ask a private question and resolve decisions in the Inbox. |
| [CLI](docs/cli.md) | Queue work, launch agents, inspect plans and read saved reviews. |
| [Local API](docs/build.md) | Build a dashboard or automate work against the same project data. |
| [Skills](docs/playbooks.md) | Let Claude Code and Codex work directly with Kiros and its playbooks. |

[Update Kiros](docs/get-started.md#update-kiros) · [Contribute](CONTRIBUTING.md) · [MIT license](LICENSE)
