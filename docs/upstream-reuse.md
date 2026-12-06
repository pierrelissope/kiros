# Upstream reuse in Kiros

Kiros bundles the pinned Cursor packs that its installed playbooks use. Each copied file retains the upstream bytes, relative path, executable mode and license. The ledger records 647 files from a single Cursor commit. Kiros keeps its own runtime bindings and user-facing skills outside the upstream directories. [File manifest](../vendor/manifest.tsv) · [Installed pack lock](../contracts/pack-lock.example.json)

## Bundled packs

| Pack | Use in Kiros |
| --- | --- |
| [pstack 0.15.51](https://github.com/cursor/plugins/tree/ab87fbc2134ca71833bfb23e44ac4cb398960053/pstack), MIT | Source of the original procedures and routing guidance. The full tree preserves relative references to supporting skills and allows existing lock files to resolve the same bytes. The repository profile and Kiros bindings decide which routes can run. |
| [Cursor team kit](https://github.com/cursor/plugins/tree/ab87fbc2134ca71833bfb23e44ac4cb398960053/cursor-team-kit), MIT | Supplies the companion skills `control-cli`, `control-ui` and `deslop`. Availability of an underlying app or control tool depends on the selected runtime. |

The default profile registers bug fixes, features, investigations, performance work, refactors, multi-phase planning and evaluations. The worker passes the original procedure and Kiros binding to the runtime. Support for invoking native roles such as `architect` and `arena` depends on the runtime. [Default profile](../contracts/profile.example.json) · [Current behavior](how-it-works.md#where-pstack-fits)

## Design references

| Reference | What Kiros uses |
| --- | --- |
| [Factory](https://github.com/addyosmani/factory/tree/8af116567166a0a16588b7ab1b9934ece0b775bc), MIT | `prove-test.sh` informed Kiros's test overlay. The worker replays the candidate's tests on the old product and requires the expected failure marker before comparing the result on the candidate. Factory's claim race and install scripts informed the lease and setup design. [Original proof script](https://github.com/addyosmani/factory/blob/8af116567166a0a16588b7ab1b9934ece0b775bc/template/.factory/scripts/prove-test.sh) · [Kiros check behavior](check-observations.md) |
| [CodeAF](https://github.com/Agent-Field/CodeAF/tree/37f713576750644c7549817250744a15315402b9), Apache-2.0 | Informed discovery with command provenance and comparison of known failures, added failures and lost test coverage. [Discovery](https://github.com/Agent-Field/CodeAF/blob/37f713576750644c7549817250744a15315402b9/internal/verify/discovery.go) · [Regression tests](https://github.com/Agent-Field/CodeAF/blob/37f713576750644c7549817250744a15315402b9/internal/verify/regression_test.go) |
| [StrongDM Attractor](https://github.com/strongdm/attractor/blob/fb57a55ed97372a27ac90102f436947e29f48426/attractor-spec.md), Apache-2.0 | Design reference for dependencies, explicit outcomes, checkpoints and retry budgets. |
| [Bombadil](https://github.com/antithesishq/bombadil/tree/ddeef36cb00289853f3f8532e085cbc296036ae9), MIT | Reference for property verification, trace replay and retaining the original failure evidence. |
| [Stripe Minions](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents-part-2) and [StrongDM](https://factory.strongdm.ai/) | References for sandbox preparation, deterministic execution steps, bounded repair and independent runtime scenarios. |

The [implementation comparison](implementation.md#reference-workflows-in-the-current-implementation) records what works today and what remains to qualify. The earlier reference copies remain available in the [original source baseline](https://github.com/pierrelissope/kiros/tree/42a30881ec1811c83488f09cd1c0d86efeacbe1d/vendor).

## Update pstack

1. Choose one immutable `cursor/plugins` commit. Review changes to enabled procedures, relative skill references, licenses, and the harness instructions.
2. Export the `pstack/` and `cursor-team-kit/` trees from that commit with their original file modes. Update `vendor/manifest.tsv` and the upstream pack entries in `contracts/pack-lock.example.json` together.
3. Review the Kiros bindings in `kiros/routes/bindings/pstack/` for changed steps or assumptions. Update each binding's upstream revision and procedure digest, then refresh the embedded bindings pack entry in the lock.
4. Verify the pinned bytes against a local clone named `cursor` under the source root. Run the package checks and exercise an affected route through setup, catalog, admission, and worker in a disposable repository.

```sh
python3 vendor/verify.py --source-root /path/to/parent-of-cursor-clone
python3 contracts/check-package.py
```

Fresh installations take the bundled lock. An existing repository keeps its reviewed `.kiros/packs.lock.json` until its maintainer proposes and applies a replacement. Runs retain the exact pack bytes under their admitted lock digest. To reinstall an older lock, supply the matching pack bytes from that release or a repository pack override. [Setup and playbook contracts](setup-and-playbooks.md)
