# Operating Kiros

Already got your first patch? Here’s the day-to-day stuff. Start a worker, check what a run did, ship a change, and pick it back up if your terminal closes.

## Install and choose a working mode

A release includes a Python wheel and standalone executables for macOS arm64 and Linux amd64. Git must be on PATH. Use a project virtual environment for a source install. The offline proof in the [first-run guide](getting-started.md#try-it-without-a-model-account) uses a deterministic worker and needs Python 3 and Git. The command adapter also accepts any locally installed executable.

Run setup from the repo you want Kiros to work on. Tell the setup skill how you’d explain the project to a teammate. To put the skill where your client can find it, choose an approved destination and run the matching command.

```sh
kiros skill kiros-setup --output "$HOME/.agents/skills/kiros-setup/SKILL.md"
kiros skill kiros-setup --output "$HOME/.claude/skills/kiros-setup/SKILL.md"
```

With a compatible installed CLI, the skill asks how far the agent can go, which runtime the user wants and where to keep shared state. For unattended setup, store the choices in a JSON file.

```json
{"state":"local","workspace_id":"engineering","repository_id":"reports","runtimes":["codex","claude"],"default_runtime":"codex","delivery_ceiling":"patch","improvement_scope":"repository"}
```

```sh
kiros setup plan --choices choices.json
```

Review the plan, then copy the complete apply command it prints. Add `--json` to planning for details and diffs. In scripts, read the `plan` field from that JSON and pass it to `kiros setup apply --plan`. Existing instructions, project checks and personalized skills may require explicit adoption. Retry an interrupted apply with the same digest or pass that digest to `kiros setup abort --plan`. Kiros admits work once the configuration is fully installed. Commit the proposed files through the repo’s normal workflow. Use `kiros setup remove` to preview uninstall and `--apply` to remove generated files and restore originals.

After applying, run `kiros registry info` to see the binding and `kiros doctor` to inspect readiness.

Set `KIROS_HOME` to choose a private location for registry state. The default on macOS is the user's Library/Application Support/Kiros directory. On Linux it is the kiros directory under XDG_STATE_HOME or ~/.local/state. The path printed by `registry info` holds the authoritative SQLite database, admitted inputs, retained procedures, setup ledger and administrative configuration. A clean clone can be linked to an existing local registry using `registry link ORIGINAL_STATE_ROOT` and then `--apply` after inspecting the binding.

## Dispatch and inspect

```sh
kiros submit 'Return an integer row_count with --json' \
  --scope 'Report CLI JSON' --accept 'cli-contract=row_count is an integer' \
  --preserve 'Keep the existing text output' --key report-cli-17
kiros playbooks --runtime codex
kiros start OBJECTIVE_ID --runtime codex --allow-unpriced --key dispatch-report-cli-17 \
  --playbook pstack/bug-fix --playbook-reason 'The JSON CLI returns a string count'
kiros worker once --runtime codex
kiros review RUN_ID
kiros inbox
kiros run get --params '{"run_id":"RUN_ID"}'
kiros state list --params '{"run_id":"RUN_ID","resource":"evidence"}'
kiros evidence get --params '{"evidence_id":"EVIDENCE_ID"}'
kiros patch RUN_ID --preview
kiros patch RUN_ID --output fix.patch
```

For a draft PR, submit with `--ceiling pull_request` and start with `--target main`. After the worker finishes, preview `kiros ship RUN_ID pull_request --preview` and request the draft with `kiros ship RUN_ID pull_request --key RELEASE_KEY`. The control plane binds the admitted base and candidate and selects the current evidence. Add `--decision ID` for each required approval. The receipt includes the provider URL after the effect succeeds. A hosted reservation is asynchronous. Follow it with `kiros review RUN_ID`. A guarded merge uses `kiros ship RUN_ID merge` on a run admitted for merge.

For a release, submit with `--ceiling deploy` and start with `--environment staging`. Use `kiros ship RUN_ID deploy --release-digest SHA256 --from-deployment CURRENT_ID --preview` to inspect the proposed transition. Omit the prior deployment ID for a first deployment. Remove `--preview` to request it. A rollback takes the previously deployed digest and the current deployment ID through `kiros ship RUN_ID rollback`. Each command is subject to the enrolled provider and release policy.

The review card displays the admitted revision, expected and observed behavior, replay commands, available artifacts and provider receipts. Use `kiros inbox` to see the question, decision ID and version. Resolve it with `kiros decide ID --version N --answer approve --reason 'Observed the required outcome'` or pass `reject`. The rationale and scoped actor are recorded.

A named criterion can be linked to a project check. A plain `--accept 'description'` gets a generated ID. For each policy obligation, review the check definition, producer and subject. A patch can carry unfinished work if the profile authorizes that stop. Require an assigned, independent or protected check in the action rules when publishing a patch must itself pass that check. The policy evaluator resolves the complete evidence set. Missing, stale, contradictory or revoked proof is visible before a guarded delivery. The optional case observation format preserves the expected failure and working control across revisions. [Case observations](check-observations.md)

A normal Codex or Claude Code worker uses its configured CLI session. Observed mode runs with that user's operating-system authority. A trusted local command can be supplied after `--` and receives the structured brief on stdin. The offline `--mediated` mode confines both the command and its project checks, filters the environment and denies network access. The worker probes the operating system enforcement before taking a lease. An offline command or verifier can use this mode. A remote model needs a separately provisioned runtime with authorized model access. [Host contract](host-conformance.md)

`worker start --runtime codex` starts a detached worker for this checkout. `worker status --runtime codex` reports its instance. `worker stop --runtime codex` drains it after its current job. Run `worker loop` in the foreground for a service manager. Use `--kind verify` for a dedicated verifier. A separate service principal, enrolled producer capabilities and the exact check/environment are required for an independent attestation.

`--allow-unpriced` makes an unpriced subscription worker eligible only within the configured controls. To enforce a finite cap, enroll a bounded quote in the host's private worker-grants.json. Each principal entry lists runtimes, kinds and capabilities. An optional integer reservation_microusd is the maximum enforceable cost of that attempt. Enroll zero only for work the operator can enforce as free. Leave unknown charges unknown.

### Turn a plan into dependent work

Start a planning run with `--mode investigate --playbook pstack/multi-phase-plan`. Its review links to the plan output. Refine the scope and acceptance criteria before using the plan to start implementation. For a single delivery, save the agreed work units in a JSON array and pass it to `kiros start OBJECTIVE_ID --units units.json`. The registry validates the dependency graph before a worker can claim any unit. A hosted caller needs `run.plan` in addition to `run.start`.

Use an `investigate` unit to answer a question, an `implement` unit to update the candidate, and `verify` or `review` units for checks on that candidate. Set `depends_on` to prerequisite unit IDs, `criterion_ids` to criteria from the objective and `required_capabilities` to the capabilities a worker must offer. A worker receives the assigned unit and summaries of its completed dependencies. Research can run concurrently. Implementation takes one writer slot per run so each edit starts from the current candidate. For independent PRs with separate landing receipts, use a [campaign](../examples/campaign/README.md).

## Run a shared service

<a id="recover-a-delivery-after-a-controller-restart"></a>

For team hosting, see [Run a shared Kiros service](shared-service.md). The same guide covers [delivery recovery after a restart](shared-service.md#recover-a-delivery-after-a-controller-restart).

## Recover, improve and extend

- Use `kiros registry export backup.zip` at the authoritative host. Verify `registry restore backup.zip` in a fresh binding, then apply with `--apply`. A restored controller starts paused. Re-enroll operator-owned credentials and provider mappings before `registry resume`. A provider effect of uncertain outcome requires reconciliation. `registry maintain` reclaims eligible artifact bytes and leaves audit records.
- Import an existing Objectives JSONL journal with `registry import-objectives FILE --source REGISTRY --objective LEGACY_ID`. Inspect the count and conflicts, then apply with `--apply`. Read the original event sequence with `registry history --source REGISTRY --objective LEGACY_ID`. Historical text is retained with its source and acquires no delivery authority.
- Every wire method is callable as `kiros NOUN VERB --params @params.json`. Supply `--key KEY` for a replayable mutation and `--version N` where the wire schema requires a precondition. Independent clients can send one complete request to `kiros rpc`. The same receipt is available after a lost response. [Integration protocol](integration-contract.md)
- An intake adapter can classify a conversation, request clarification or dispatch a structured objective. A friction group can become a separate improvement objective with a reviewed adoption decision. [Intake and promotion examples](../examples/intake/README.md)
- A campaign holds independent child objectives and advances on their actual destination receipts. The evaluation commands compare paired trials and account for unknown cost and follow-up. [Runnable campaign and evaluation examples](../examples/campaign/README.md)
- A SQLite installation has one authoritative host. PostgreSQL supports multiple active controllers over the same transactional registry and provider ledger. Provision matching protected files and Git objects on the hosts. Enroll a workspace pool to divide worker slots fairly across repositories. [PostgreSQL operations](postgresql.md) · [Workspace pools](workspace-pools.md)

A repository-object submission can refer to the admitted baseline, a commit reachable from a repository branch or tag, or material already readable on that run. Submit a detached, unpublished commit with a run-scoped Git bundle. Keep private candidate refs in the Kiros namespace.

## Installation qualification

Run `python contracts/check-package.py` for the public contracts and upstream hashes. Run `python -m unittest discover -s tests -v` for registry, worker, policy, hosted, recovery, campaign and terminal behavior. Build the wheel with `python -m build --wheel --outdir dist`. The two release builders run `scripts/build-release.sh PATH_TO_WHEEL OUTPUT_DIRECTORY` and then `python scripts/smoke-release.py PATH_TO_BINARY` against the actual executable.

The Linux worker requires bubblewrap and a kernel that permits it to create its isolation namespace when mediated execution is selected. Restricted container runtimes can refuse this operation. Kiros probes this before claiming work. macOS uses the platform sandbox. The CI matrix builds on the hosted runner architectures documented by GitHub. [GitHub runner reference](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)

The registrar, public RPC, Git provider and controlled release environment can be qualified with disposable identities. External production sign-off includes draft-triggered CI, conditional merge on the enrolled protected branch, model-account access and organizational role mappings. The first-party open-source license remains an owner decision before public distribution. [Host qualification scenarios](host-conformance.md)
