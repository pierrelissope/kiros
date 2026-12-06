# Kiros documentation

Install Kiros, give an agent a task, and follow the run through review and delivery.

<div class="docs-paths" markdown="1">
<div class="docs-path" markdown="1">

## [Installation](installation.md)

Set up the CLI, connect a Git repository and check that your runtime is ready.

</div>
<div class="docs-path" markdown="1">

## [First patch](getting-started.md)

Give your agent a bug to fix, inspect the evidence and export the patch.

</div>
<div class="docs-path" markdown="1">

## [How it works](how-it-works.md)

Follow one request through playbook selection, execution, review and delivery.

</div>
</div>

For everyday commands, see [Operate Kiros](operation.md). To change how work runs in a repository, see [Setup and playbooks](setup-and-playbooks.md).

## Run Kiros for a team

- [Run a shared registry](operation.md#run-a-shared-service)
- [Share worker slots across repositories](workspace-pools.md) and [run multiple controller hosts](postgresql.md)
- [Use protected GitHub CI evidence](protected-github-ci.md) and [record individual check observations](check-observations.md)

## Build on Kiros

- [Use the public protocol](integration-contract.md) from your own bot, UI or intake adapter.
- [Find where to add a capability, skill or playbook](extension-authoring.md#where-a-change-belongs) and [bring a worker, verifier or forge](extension-authoring.md) and [qualify a worker host](host-conformance.md).
- [See which upstream sources are included](upstream-reuse.md).

## Contribute to Kiros

| Path | What you will find |
| --- | --- |
| [kiros/](../kiros/) | CLI, registry, worker and delivery code. Start with `cli.py` for terminal commands, `execution.py` for run admission, `worker.py` for execution and `delivery.py` for shipping. |
| [skills/](../skills/) | The `kiros-setup` and `kiros-work` instructions installed in coding agents. |
| [contracts/](../contracts/) | Protocol and configuration schemas, fixtures and contract checks. |
| [examples/](../examples/) | Runnable examples for intake, campaigns, external packs and protected CI. |
| [tests/](../tests/) | Integration tests, including end-to-end CLI and recovery paths. |
| [vendor/](../vendor/) | Pinned upstream sources and their licenses. |
| [scripts/](../scripts/) | Release tooling and the smoke test for the packaged CLI. |
| `dist/` | Generated wheels, binaries and checksums. See the [original v2 exports](https://github.com/pierrelissope/kiros/tree/42a30881ec1811c83488f09cd1c0d86efeacbe1d/dist) for the frozen specification and source snapshot. |

To preview documentation changes, install the [docs dependencies](https://github.com/pierrelissope/kiros/blob/main/docs/requirements.txt) and run `python -m mkdocs serve` from the repository root. GitHub Actions builds the site with `python -m mkdocs build --strict` and publishes it when changes reach `main`.

The intended product behavior is in the [product specification](product-spec.md) and [user journeys](user-journeys.md). The [acceptance catalog](acceptance.md) describes the conformance tests for that vision. The [implementation plan](implementation.md) records the original delivery sequence. Run [qualification checks](operation.md#installation-qualification) before claiming support for a new path.
