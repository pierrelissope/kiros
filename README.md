# Kiros

**The building block for your software factory.**

Kiros is an open-source core for teams that build software with coding agents. Give an agent an objective. Kiros records it, prepares a separate Git checkout and keeps the result for review. Launch a Claude or Codex owner in that checkout. It chooses the playbook for the task and can delegate to its own helpers.

Kiros includes the [pstack skills and playbooks](skills/pstack). Run `kiros playbook` to browse the workflows, or `kiros skill poteto-mode` to locate the router in any runtime that can read local files.

[Get started](docs/get-started.md) · [How it works](docs/how-it-works.md)

To launch Claude or Codex in a persistent terminal, install Herdr Core (`hc`) and sign in to your chosen agent CLI. An existing agent can use the checkout, queue, plans, inbox and reviews without Herdr. [Herdr Core installation](https://herdr.dev/core/)

## From a request to a review

> Fix the export that crashes on an empty list. Open a draft PR.

Your agent picks up the objective and follows your project's practices. Kiros runs your checks against the committed change. Open the PR description to read why the fix was needed, how it works, and which commit passed verification. Ask for a patch to apply yourself or a report for an investigation.

[Launch an owner, wait for another objective, or hand off between runtimes](docs/coordination.md)

## Make the factory yours

- **Define the work.** Share checks and practices in Git, or keep `.kiros/` local with `kiros setup --local`. Your agent can delegate steps using its own tools.
- **Choose the interface.** The CLI, agent skill and your own clients share one local API. A dashboard can read the same queue your agent uses. [Build a queue viewer](docs/build.md)
- **Improve a practice.** Record recurring problems on objectives, try a change to the playbook, then compare the results before adopting it [Examples](docs/examples.md)

[Documentation website](https://pierrelissope.github.io/kiros/) · [Contribute](CONTRIBUTING.md) · [API reference](docs/api.md) · [MIT license](LICENSE)
