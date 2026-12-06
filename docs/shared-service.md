# Run a shared Kiros service

Ready to share Kiros with your team? Put the registry on one host. Everyone keeps their own checkout, workers can pick up the same queue, and you can see what’s shipped. If you need to share worker slots across repos or run multiple controllers, go from there. [Workspace pools](workspace-pools.md) · [PostgreSQL](postgresql.md)

## Prepare the host

Provision a Git checkout and apply a **local** setup on the authoritative host with the intended workspace and repository IDs. That host needs durable Git objects as well as a private state volume. Use `registry info` to find its state root. Give the service process an operator-owned configuration such as the following. Choose a high-entropy service credential through the organization's provisioning system. Store its SHA-256 hex digest in this file and provision its value separately to the client.

```json
{
  "public_origin": "https://factory.example.org",
  "repositories": [
    {"workspace_id":"engineering","repository_id":"reports","repository":"/srv/kiros/reports","state_root":"/srv/kiros/state/reports"}
  ],
  "principals": [
    {"id":"intake","token_sha256":"REPLACE_WITH_TOKEN_SHA256","grants":[
      {"workspace_id":"engineering","repository_id":"reports","capabilities":["contract.read","objective.write","objective.read","run.start","run.read","source:chat"]}
    ]}
  ]
}
```

## Start the service

Start `kiros serve --config /srv/kiros/service.json --listen 127.0.0.1 --port 8765`. Publish it through a TLS reverse proxy. The service reloads principal grants and checks scope on RPC and byte transfers. Use a distinct principal for each verifier, intake source and approving role. Roles use `role:NAME`, protected check issuers use the registered producer and check grants, and provider actions use `delivery:ACTION`. Review the catalog's capability for each RPC method before enrolling a principal. Provider credentials belong to the separate service or adapter identity. A portable client can start with one scope and the bundled intake probe. [Wire schema](../contracts/protocol.schema.json)

## Connect clients and workers

Set up each client clone with `state: "hosted"`, the same workspace and repository IDs, and `service_url` equal to the public origin. Supply the client credential through `KIROS_TOKEN`. Each command now uses the hosted registry. Worker enrollment is scoped on the service and a worker still needs its own checkout and pinned procedures. A client can disconnect after submitting. A separate worker can publish an unpublished candidate via a checked Git bundle. The service dispatches pending authorized deliveries and reconciles ambiguous responses. Loopback HTTP is supported for integration tests.

## Configure delivery and verification

The installed profile is a snapshot. To apply an organization policy, put a schema-valid policy.json in the authority's private registry directory and review and apply a new setup plan. Candidate code cannot edit this registry input through its repository checkout. Manage trusted providers through providers.json in the private state directory. A GitHub draft needs explicit repository and branch mappings, scoped Git transport access and an authorized gh identity. Guarded merge also requires an enrolled exclusive target writer and matching provider protections. The controlled reference environment persists the exact bytes for each observed deployment. `kiros environment staging --output artifact.bin` retrieves its current release from the authority. A production destination can enroll its own compare, send and lookup implementation. [Adapter registration](extension-authoring.md)

A protected GitHub check can run in a separately enrolled verifier repository. Prepare the scoped request with `github-ci prepare`, then import the completed GitHub Actions run. Kiros verifies the workflow, grading sources, checked-out revision, attempt and artifact before recording evidence. [Protected CI guide](protected-github-ci.md)

## Recover a delivery after a controller restart

The hosted service runs a dispatcher for each configured repository. A slow forge in one repository leaves the other dispatchers free to ship. Each dispatcher checks the original requester's current grants, decisions and exact binding before continuing a draft or merge that is still in preflight.

A GitHub draft can continue from its first lookup or from its verified proposal branch. The controller durably records the submission boundary immediately before creating the PR. A guarded merge records its own boundary under the repository and branch lock immediately before the conditional merge request. While a write is uncertain the controller reads the provider, and an uncertain merge keeps its branch guard. A preflight cancellation releases only that delivery's merge guard. Drain controllers using the older merge protocol before upgrading a shared provider ledger. Older merge guards without a recorded boundary require authoritative readback. A backup restored in paused mode requires the provider reconciliation described below.

For a reservation cancelled while still queued, submit a fresh request with a new operation key, a current run version and the required decisions. The new reservation has its own delivery ID. The original delivery and request receipts remain available for audit. A request that may already have reached the provider continues under its original effect identity.
