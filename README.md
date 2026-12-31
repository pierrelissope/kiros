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

In **Objectives**, each request has one row. Expand it to see the sub-objectives, what’s running and what each part needs. Open the parent to review the [proposed plan](docs/initiatives.md) before work starts. A coordinator checks the combined result.

## Set up your software factory

On macOS or Linux, install Kiros once with Bun. For a standalone binary, see [installation options](docs/get-started.md#install-kiros).

```sh
bun add --global github:pierrelissope/kiros
kiros install-skills
kiros --version
```

Open your project in a Git repository with at least one commit. Start a **new** session in your signed-in agent and enter one of these prompts.

- **Codex** — `$kiros Set up Kiros for this project.`
- **Claude Code** — `/kiros Set up Kiros for this project.`

Review the proposed checks and choose whether to share `.kiros/` in Git or keep it local. For manual setup, run `kiros setup` in the project.

### Try your first objective

Run `kiros web` in the project and open the address it prints. Choose **New objective** and describe the result you want.

- **With [Herdr Core](https://herdr.dev/core/)**, choose **Create objective** to launch triage. Clear **Start work automatically after triage** if you want to decide when implementation starts.
- **Without Herdr**, choose **Advanced options → Direct objective → Add to queue**. [Prepare the checkout and use your open agent](docs/get-started.md#get-your-first-result).

> [!IMPORTANT]
> Kiros launches owners with runtime command confirmations disabled. Codex also runs without its sandbox. A Git worktree separates Git changes but does not restrict system access. Use an isolated environment to limit agent access.

## Decide what counts as verified

Kiros runs the checks you configured against the delivery commit. A passing test suite only covers the cases it exercises. Ask for evidence of the behavior you care about and review any limits before accepting the result.

- [Set project practices](docs/memory.md) and choose [playbooks](docs/playbooks.md) for different kinds of work.
- [Require an independent review](docs/reviews.md) or [set a merge policy](docs/merge.md) for higher-risk changes.
- [Turn recurring problems into practices](docs/improvement.md) and track whether they recur.
- [Build a client](docs/build.md) on the same local API as Kiros Web and the CLI.

[Update Kiros](docs/get-started.md#update-kiros) · [Contribute](CONTRIBUTING.md) · [MIT license](LICENSE)
