# Kiros documentation

Kiros is the open-source building block for **your software factory**. You choose the agent, playbooks and checks for your project. Kiros provides the local API that connects a request to the result you review.

Suppose you ask your agent to fix an export that crashes on an empty list and open a PR. Kiros queues the objective and prepares a separate Git checkout. The agent makes the fix there using your project’s practices. Kiros runs your checks against the commit. The PR description explains what went wrong, what changed and which checks passed.

## Start with a project

Follow [Get started](get-started.md) to install Kiros, configure your project and read your first report. [How it works](how-it-works.md) follows the same objective from queue to delivery.

## Work with Kiros

- Run `kiros web` to open the local factory, answer the Inbox and review completed work. [Open the factory](get-started.md#open-the-factory)
- [Examples](examples.md) show how to produce a report, deliver a patch and improve a playbook.
- [Build on the API](build.md) walks through a queue viewer connected to your own project. Use the [API reference](api.md) to look up methods and parameters.
- [Contribute](contribute.md) explains how to run the project and its tests.
