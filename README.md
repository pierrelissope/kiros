# Kiros

**From objectives to verified software.**

Kiros is an open-source software factory that runs locally with Claude Code and Codex. Submit work, make decisions and review results. Kiros coordinates the agents, keeps track of each objective and checks the committed changes in a fresh Git worktree.

[Get started](docs/get-started.md) · [Documentation](https://pierrelissope.github.io/kiros/) · [Documentation en français](https://pierrelissope.github.io/kiros/fr/) · [CLI](docs/cli.md) · [API](docs/api.md)

## Follow the work without managing agent sessions

> Fix the CSV export that crashes when a filter returns no orders. Show me what the downloaded file contains.

1. **Submit the request.** [Triage](docs/routing.md) checks whether the problem still exists. For a single fix, an agent can take ownership of the objective, reproduce the crash and work in a separate checkout.
2. **Make the product decision.** Should the export contain just the column headers, or should the app disable the download? Answer in the [Inbox](docs/web.md). Other objectives can keep moving.
3. **Review the result.** Inspect the example file, the patch and the output of your configured checks. Ask for a second example with one order. The [follow-up](docs/artifacts.md) stays attached to the version you reviewed.
4. **Accept a specific version.** Choose **Mark as done** on the latest eligible result. Publishing a pull request and merging it are separate actions.

For larger requests, approve an [initiative](docs/initiatives.md) with several objectives. A coordinator tracks dependencies and checks the combined result. You can [switch agents](docs/coordination.md) without losing the plan, decisions or checkout.

## Set up your software factory

You'll need macOS or Linux, Git, Bun and a repository with at least one commit. Run these commands from that repository.

```sh
bun add --global github:pierrelissope/kiros
kiros install-skills
```

Open a new session in the repository. Enter `$kiros Set up Kiros for this project.` in Codex or `/kiros Set up Kiros for this project.` in Claude Code. Review the proposed checks and decide which practices to share in Git. For manual setup, run `kiros setup`.

To let Kiros launch agents, install [Herdr Core](https://herdr.dev/core/) and sign in to your agent CLI. You can also [work with an agent you already have open](docs/get-started.md#install-kiros).

> [!IMPORTANT]
> Kiros launches owners with runtime command confirmations disabled. Codex also runs without its sandbox. A Git worktree separates Git changes but does not restrict system access. Use an isolated environment to limit agent access.

Run `kiros web`, open the local address it prints and choose **New objective**. [Try a read-only report first](docs/get-started.md#get-your-first-result).

## Decide what counts as verified

Kiros runs the checks you configured against the delivery commit. A passing test suite only covers the cases it exercises. Ask for evidence of the behavior you care about and review any limits before accepting the result.

- [Set project practices](docs/memory.md) and choose [playbooks](docs/playbooks.md) for different kinds of work.
- [Require an independent review](docs/reviews.md) or [set a merge policy](docs/merge.md) for higher-risk changes.
- [Turn recurring problems into practices](docs/improvement.md) and track whether they recur.
- [Build a client](docs/build.md) on the same local API as Kiros Web and the CLI.

[Update Kiros](docs/get-started.md#update-kiros) · [Contribute](CONTRIBUTING.md) · [MIT license](LICENSE)
