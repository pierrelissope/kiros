# Contribute to Kiros

Looking for the bit that starts a run, picks a playbook, or ships a patch? Here’s where to look before you start grepping.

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
