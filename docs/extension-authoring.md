# Bring a playbook, worker, verifier or forge

A maintainer of a reporting CLI wants every automation-facing bug fix to preserve the command's JSON and its human-readable output. An external team supplies the procedure. The maintainer keeps the project's command, acceptance criteria and delivery policy. A second worker will verify the result independently. This guide takes that change through a local patch and describes the additional registration needed for a draft PR on another forge.

The fixture checks and digest checks below work from this repository today. Commands beginning with `kiros` specify the reference v2 implementation's acceptance behavior. They become runnable when that implementation is installed. No dependency on a Kiros SDK is required. [Integration protocol](integration-contract.md)


## Where a change belongs

| You are adding | Edit here |
| --- | --- |
| A check for one repository | Its `.kiros/profile.json`. Add the command under `capabilities`, a named observation under `checks`, and the shipping obligation under `rules` if needed. |
| A playbook for one repository or team | Its own pack under `.kiros/packs/<id>/`. Pin the procedure and binding in the lock, then assign the export in `profile.playbooks`. [Runnable example](../examples/pack/) |
| Kiros support for a pstack procedure | The Kiros-owned binding in [`kiros/routes/bindings/pstack/`](../kiros/routes/bindings/pstack/), its pinned export and the project profile that enables it. |
| Instructions for a person using Kiros through Codex or Claude Code | The Kiros entry skills under [`skills/`](../skills/). |
| A runtime, verifier, forge or new controller operation | Use adapter enrollment for an external implementation. Add shared engine behavior under [`kiros/`](../kiros/) and extend the public contract when clients need a new operation. |

The trees under [`vendor/`](../vendor/) are upstream snapshots. Refresh them from a specific revision using the [pstack update procedure](upstream-reuse.md#update-pstack).

## Install an external playbook in a clean repository

The example contains [the external playbook](../examples/pack/packs/cli-contract/playbooks/cli-contract.md), [its portable step bindings](../examples/pack/packs/cli-bindings/bindings/cli-contract/cli-contract.json), [the lock](../examples/pack/packs.lock.json), [the complete repository profile](../examples/pack/profile.json) and [the failing CLI fixture](../examples/pack/fixture/report.py). The complete example uses `cli-contract/cli-contract` for the `bug` intent. An adopting repository can add both pack entries to its existing lock, sort them by ID and change only `playbooks.bug` plus the applicable check and rule in its own profile. Existing names with different contents require an explicit replacement in the configuration review.

From the Kiros specification repository, create a disposable Git repository. The import is deliberately local so this walkthrough still works offline.

```sh
spec_root=$(pwd)
demo_root=$(mktemp -d)
mkdir -p "$demo_root/.kiros/packs"
cp -R "$spec_root/examples/pack/packs/." "$demo_root/.kiros/packs/"
cp "$spec_root/examples/pack/packs.lock.json" "$demo_root/.kiros/packs.lock.json"
cp "$spec_root/examples/pack/profile.json" "$demo_root/.kiros/profile.json"
cp "$spec_root/examples/pack/fixture/"*.py "$spec_root/examples/pack/fixture/report-cases.json" "$demo_root/"
cd "$demo_root"
git init -q
git add .
git -c user.name='Kiros Fixture' -c user.email='fixture@example.invalid' commit -qm 'Fixture baseline'
python3 -B -m unittest -v test_report_contract
```

The command exits 1. `test_machine_output_has_integer_count` observes a string where the client requires an integer. `test_default_output_stays_readable` passes. These observations distinguish the seeded bug from a missing Python interpreter or malformed JSON. For publication, an independent Kiros supervisor runs the CLI twice and grades its actual output against the digest-pinned black-box case file. It records both the original type failure and the preserved text output. Editing the repository’s unit tests cannot change that verdict. [Protected assertions](../examples/pack/fixture/report-cases.json)

1. Run `kiros setup plan --json` in the fixture. The plan reads the checked-in declarations, binds the repository, resolves the two pack sources and shows the remaining runtime and verifier prerequisites. Review the plan and run `kiros setup apply --plan <returned-digest> --json`. A missing verifier can leave setup complete with one unavailable check. The engine names that missing grant when showing the publication boundary.
2. Enroll the verifier as described below. On a metered model supply a compatible provider that can honor the profile's finite cap. Run `kiros doctor --exercise cli-contract --json` in an authorized fixture. The result distinguishes a successfully invoked check whose assertions failed on this baseline from a driver that failed to start. Confirm that the protected definition includes the original two assertions and that the verifier can resolve the fixture's Git objects.
3. In the chosen terminal ask “Fix the machine-readable report count, preserve the text output, return a patch.” The client submits an objective and starts `implement` with ceiling `patch`. `run.get` must identify `cli-contract/cli-contract`. The expected change replaces `str(count)` with `count`. The implementer records a candidate, and the independent verifier runs the protected check on those exact bytes. The local delivery adapter exports the resulting patch and returns its artifact ID. Applying it to a clean copy of the named baseline makes both tests pass.
4. Install the same pack in another repository by copying the verified source directories and the two lock entries through its normal configuration review, then supply that project's `cli-contract` command. The source path in each entry is relative to that repository. To distribute from a package registry or Git instead, supply an immutable registry revision or full Git OID plus a source locator that resolves the pack root. Changing those pins requires updating the binding's source tuple, its digest and its containing lock. A signed or trusted registry can distribute the same bytes to many repositories.

## How a worker discovers the right procedure

`repo:<relative-directory>` resolves against the protected repository baseline selected for admission. The worker reads the pinned Git objects or a trusted immutable copy. `embedded:<id>` resolves inside the verified Kiros distribution. An installation may also register an allowed external Git or registry source resolver. In every case, fetch the exact revision and verify each raw file digest. Reject unresolvable sources, traversal, unexpected symlinks, duplicate IDs and missing files. Project changes to their own pack become proposed configuration for a subsequent run. [Lock schema](../contracts/pack-lock.schema.json) · [Setup rules](setup-and-playbooks.md)

For repo and embedded examples the content revision is reproducible. Sort the inventory by the UTF-8 bytes of the relative path. For each file concatenate the path, one tab, its lowercase raw SHA-256 hex and one LF. Take SHA-256 over all those bytes and prepend `sha256:`. This convention covers the file inventory. The separately pinned lock digest also covers exports, capabilities, locators and their exact serialized representation. Restrict these inventory paths to slash-separated UTF-8 names without control characters. External Git sources keep their commit identity as the revision and the lock still records each file SHA-256.

From the specification repository, verify the external pack's raw files and content revisions before importing them. This uses only the Python standard library.

```sh
python3 - <<'PYTHON'
import hashlib
import json
from pathlib import Path

root = Path("examples/pack")
for pack in json.loads((root / "packs.lock.json").read_bytes())["packs"]:
    directory = root / "packs" / pack["id"]
    paths = sorted(pack["files"], key=lambda name: name.encode("utf-8"))
    assert {p.relative_to(directory).as_posix() for p in directory.rglob("*") if p.is_file()} == set(paths)
    inventory = bytearray()
    for name in paths:
        digest = hashlib.sha256((directory / name).read_bytes()).hexdigest()
        assert pack["files"][name] == "sha256:" + digest, name
        inventory.extend(f"{name}\t{digest}\n".encode("utf-8"))
    assert pack["revision"] == "sha256:" + hashlib.sha256(inventory).hexdigest()
    print(pack["id"], pack["revision"])
PYTHON
```

The binding format in the examples is `kiros.route-binding.v1`. Each document has a `source` tuple with pack ID, immutable revision, exported name, path and raw file digest, a `target` runtime selector, and ordered `steps`. A step has an upstream step reference, portable operation name, required capability IDs, handler, permitted fallback and an observable result. These are execution instructions for a registered host. They create zero identity or action grants. A binding package exports its JSON as data so the host can identify it before starting the model.

For each selected route, inspect locked exports under `bindings/<source-pack>/<export>.json`. A runtime-specific binding may instead use `bindings/<source-pack>/<export>.<runtime>.json`. Confirm its complete source tuple against the route export and verify its own file digest. Prefer exactly one matching runtime-specific binding, otherwise require exactly one `portable` binding. Ambiguous winners, missing bindings or mismatched tuples block that route with the source path and reason. A pack-local procedure that uses the portable vocabulary follows the same resolution. `run.input` supplies the exact lock, profile and policy bytes to an authorized worker. The worker resolves pack contents using the registered locators.

| Binding field | Worker behavior |
| --- | --- |
| `step`, `operation`, `result` | Present steps in declared order to the assigned owner and retain a checkpoint with the source step, result or blocker. A sample's operation names describe the typed work that its binding expects. |
| `handler: project.check` | Resolve the named check through the profile's `checks` and `capabilities`, execute the declared argv in its registered working directory and retain the actual result. For the CLI example the single check is `cli-contract`. A generic route takes its check IDs from the scoped criteria/work assignment. If it cannot identify the required check, stop for resolution. |
| `handler: runtime` | Assign or execute the named unit in the admitted workspace and budget. Model and terminal choices live in the registered runtime adapter. |
| `handler: verifier` | Execute the check through a worker or attestor that satisfies its producer class. A required independent origin remains mandatory. |
| `handler: controller` | Ask the authorized controller to evaluate, reserve and reconcile the requested destination. A worker cannot grant itself that effect. |
| `fallback` | `block` preserves the missing obligation. `serial` permits a serialized execution of the same role duties within budget and makes the substitution visible. `authorized-stop` returns the actually requested and permitted destination or the owner of the unfinished decision. A fallback never expands a grant or changes an acceptance criterion. |

The [default lock](../contracts/pack-lock.example.json) pins the first-party bindings in [`kiros/routes/bindings/pstack/`](../kiros/routes/bindings/pstack/), including the six steps of [`pstack/bug-fix`](../kiros/routes/bindings/pstack/bug-fix.json). Older locks refer to the identical bug-fix bytes under the `kiros-bindings` pack ID. Setup can still resolve that ID. A missing compatible binding shows up in `kiros playbooks` and `kiros doctor`. [Upstream inventory](upstream-reuse.md) · [Runtime behavior and fallback](host-conformance.md)

## Enroll an implementation

A pack is repository configuration. A worker, verifier or forge adapter is a trusted executable installed by a host operator. Registration has two parts. The local supervisor identifies the executable and where to run it. The registry administrator or hosted identity service grants its principal particular work kinds, repositories, targets, checks and RPC capabilities. Each job receives the intersection. Copying a registration document into a project grants nothing.

The proposed reference local administration interface accepts `kiros adapter plan --registration <file> --json`, then `kiros adapter apply --plan <digest> --json`. The same commands can connect an already-authorized local executable to a hosted registry. `plan` is read-only. It resolves the executable path and SHA-256, canonical scope and requested bindings, consults existing enrollment, shows differences and reports unresolved grants. `apply` verifies the old installed digest and proposed bytes, writes an operator-owned registration and returns the adapter ID, revision, effective scope, capabilities, readiness and missing grant owner. Reapplying converges. `kiros adapter remove --id <id> --json` previews removal and `--apply` disables future admissions, fences active leases and preserves recorded receipts and any pending provider reconciliation. These are local administration commands. Public RPC remains unchanged.

A local registration document uses this input shape. The following example describes a verifier binary supplied by the adopting team. Replace the illustrative executable path, digest, scope and identity references with the actual installation. `registry_identity_ref` and `provider_identity_ref` name administrator-provisioned identities. No credential value belongs in this document.

```json
{
  "version": 2,
  "id": "reports-verifier",
  "role": "verifier",
  "argv": ["/opt/reports/bin/kiros-worker", "verify"],
  "executable_sha256": "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "scope": {"workspace_id": "demo", "repository_id": "reports"},
  "registry_identity_ref": "local:reports-verifier",
  "kinds": ["verify"],
  "abilities": ["workspace.read", "check.run"],
  "checks": ["cli-contract"],
  "producer": "independent"
}
```

| Registration input | Meaning and validation |
| --- | --- |
| Common | Require `version`, stable `id`, `role`, absolute executable `argv`, `executable_sha256`, `scope`, `registry_identity_ref`, allowed work `kinds` and claimed execution `abilities`. `role` is `runtime`, `verifier` or `delivery`. Reject unknown fields and an argv executable whose resolved bytes differ. Trust the executable's installed dependencies under the host's normal release controls. Use one registration per scope, or expand an administrator-approved repository list to separate bindings. |
| Runtime | Require `runtime_id`, `execution_mode` (`observed` or `mediated`) and supported `kinds` drawn from `investigate`, `implement`, `review`. An optional provider account reference supplies model access. Enforcing a hard stop point on the implementing worker requires mediated isolation. Add the enabled runtime ID to `profile.runtimes` through normal project review and optionally select it as `default_runtime`. Other runtimes stay available for the same objective. |
| Verifier | Require `checks`, producer class and `kinds: ["verify"]` for a polling verifier. The issuer enrollment resolves each named check to an allowed immutable definition and permitted environment. The registry validates the separation claimed by `independent` or `protected_ci`. A trusted CI callback can use a verifier identity and direct attestation configured with the hosted service and omit local process registration entirely. |
| Delivery | Require `provider`, `actions`, `targets`, `provider_identity_ref` and `kinds: ["deliver"]`. Each target uses the protocol's kind/ID pair and the registry's stable repository/forge mapping. Actions describe exercised provider guarantees. A draft-only adapter can advertise `pull_request` for `{"kind":"branch","id":"main"}`. Multiple eligible registrations for the same action and target require an explicit administrator-selected provider. An ambiguous route cannot issue a write. |

The supervisor starts the admitted executable as an argv vector with an operator-controlled environment. It supplies a private read-only JSON context file through `KIROS_ADAPTER_CONTEXT`. The v2 local context contains `version`, `adapter_id`, `scope`, `transport` (`local-cli` or `https-rpc`), `endpoint`, `registry_identity_ref` and the approved `repository_locator`. `endpoint` is the installed CLI path for local transport or the configured `/v2/rpc` URL for hosted transport. The local adapter invokes that CLI with `rpc` under its enrolled OS identity or scoped local broker. A hosted adapter resolves its own service-issued credential through its identity provider and authenticates over TLS. Runtime and forge provider credentials are separately provisioned to their respective processes. An implementation unable to isolate the verifying credential from the implementing process cannot claim independent provenance. [Provider and runner guarantees](host-conformance.md)

The registry's enrollment may be provisioned by a hosted admin UI, infrastructure configuration or the existing identity provider. The service must return an authenticated principal ID, scope, granted methods/capabilities, admitted kinds or check definitions, expiry/revocation owner and readiness. Role declarations in the example are claims for the administrator to confirm. `contract.describe` returns the current effective wire capabilities for each identity. Policy, not the registration file, is the source of the granted values.

## Attach a worker, verifier and forge to one objective

| Component | Calls made by the implementation | Acceptance observation |
| --- | --- | --- |
| Third-party worker | Authenticate, call `contract.describe`, then `work.claim` with its approved `kinds` and execution abilities. Use `run.get`, `objective.get` and `run.input` for the pinned brief. Prepare the checkout, renew with `work.renew`, register its candidate with `run.candidate`, then `work.finish` with the lease, outcome, summary and usage. If it owns planning, use `run.plan` within the additional grant. | Its runtime appears on the admitted run. Restarting a worker recovers the checkpoint. A stale generation cannot publish a candidate. A request to claim another repository or another role is denied or returns no eligible work as applicable. |
| External verifier | Claim `verify`, read its bound subject and check assignment, independently fetch the exact commit, run the protected check and upload its output with `artifact.put` or the staged artifact sequence. Call `evidence.record` with the exact subject, claim lease, check definition digest, expected/observed data and artifact IDs. Finish with its own lease and usage. A separately enrolled CI attestor can call `evidence.record` without a worker lease under its direct attestation grant. | The original red evidence and candidate green evidence remain distinguishable. Self-reporting the same green assertion through the implementation identity never fills the independent slot. Replacing the candidate makes the older result ineligible. |
| External forge | A permitted caller uses `delivery.evaluate` and `delivery.request` for the chosen binding. The registered delivery worker claims `deliver`, reads `delivery.get` using the assigned ID and resolves a remote operation by that canonical effect key. At send time the trusted delivery broker must recheck the original reservation, current policy and approvals under the provider guard. The worker uses the approved operation identity for the write, then reads the result. The requestor’s delegation is retained on the reservation. Return `work.finish` with `receipt` and usage. A timeout uses the unknown outcome and reconciliation path in the wire contract. | Point the fixture at a disposable target and open a draft. The receipt binds action, destination effect ID, observed head, provider result and observation time. Lose the response after the forge creates the PR. A second client surfaces that same PR. An adapter that cannot distinguish absence from a delayed write leaves the effect reconciling. |

`work.claim` needs the `work.claim` RPC capability. Renewal and finish need `work.execute`. The corresponding grants for reading inputs, publishing a candidate, attaching proof and inspecting delivery are `run.input`, `run.candidate`, the pair `artifact.write` and `evidence.write`, and `delivery.read`, respectively. Common reads use `contract.read`, `objective.read` and `run.read` where needed. A delivery worker can fulfill a previously authorized reservation without owning `delivery.request`. Use the versioned schema for exact fields, CAS requirements and action-specific receipts. [Wire fixtures](../contracts/protocol-examples.json) · [Machine contract](../contracts/protocol.schema.json)

### A forge executable at the trusted dispatch gate

A delivery registration supplies `host_capabilities` containing `reserve`, `compare`, `correlate` and `lookup`. The installed record lives at `<registry-root>/adapters/<id>.json`. Its `targets` use protocol kind/ID pairs. The dispatch gate resolves built-in and external candidates together. An operator can select one explicitly in `providers.json`, for example `{"routes":{"pull_request/branch/main":"company-forge"}}`. An unselected tie blocks delivery. The registry pins the selected provider identity, executable digest and configuration on reservation. Changing the route before send invalidates the reservation. After an ambiguous send the gate consults the original provider for readback, even if a different provider is now the default.

The gate invokes the registered argv without a shell in a private working directory. Its single JSON input contains `version: 2`, `operation` (`send` or `lookup`), `scope`, the canonical `effect_key`, and the complete `binding`. `KIROS_PROVIDER_IDENTITY_REF` names the operator-provisioned provider identity. The subprocess resolves its credentials through its installed service integration. It receives no registry grant in the request. Perform all remote target comparisons, including a base comparison required by a bound merge, at the guarded provider operation.

Return one JSON object with the same `binding` and `effect_key`, a `state` of `succeeded`, `failed` or `reconciling`, and either a complete protocol `receipt` or a human-readable `reason`. A definitive rejection reports `failed`. Unknown results report `reconciling`. After a successful send the gate calls `lookup` independently before accepting the outcome. A crashed send resumes with `lookup` only. Persist a provider correlation before any irreversible mutation, retain it across restarts, and require the observed immutable revision or release digest in the lookup receipt. An unexpected binding, malformed receipt, mismatched digest or unavailable executable keeps the effect unresolved.

## Pass the extension acceptance check

A release tester installs the sample pack in two fresh clones and independently runs the following cases. Record driver/worker version, scope, actual grants, lock/profile/policy digests, candidate OID and resulting artifact or provider receipt.

| Exercise | Required result |
| --- | --- |
| Repeat setup and dispatch the CLI fix to a third-party runtime. | Zero duplicated setup writes. The selected run resolves the same portable steps in both clones. Baseline fails the type assertion, candidate passes both checks and a clean clone can apply the delivered patch. |
| Alter one locked playbook byte. Then restore it and introduce a second matching binding of equal priority. | The first attempt reports the offending digest. The second reports the competing pack/export IDs. Neither launches a worker. |
| Withhold the independent enrollment, then add it without changing the objective. | Implementation can prepare its candidate. The pending check names its owner. Only the newly authenticated verifier's exact-subject evidence makes the delivery eligible. |
| Install two forge adapters for the same action without selecting a provider. Then select one explicitly and lose its post-create acknowledgment. | Ambiguous installation performs zero writes. With a selected provider the original effect reconciles to exactly one observable draft PR. Existing candidates and evidence stay attached. |
| Revoke the adapter, rotate its executable, and try the old local plan. | Registration detects changed bytes, stale leases cannot publish and the old image cannot re-enroll itself. An already-submitted remote effect remains available for reconciliation. |

The local fixture's two tests demonstrate a behavioral change. Full adapter conformance also requires a working v2 registry, real authenticated identities and the provider fault cases above. [Host acceptance matrix](host-conformance.md) · [Release acceptance catalog](acceptance.md)
