# Share worker capacity across repositories

A workspace with six available workers can reserve two for one busy repository and let other repositories compete for the remaining slots. Separate scheduler processes use one coordination database and the same workspace configuration. A scheduler rotates through repositories in sorted ID order, starting after the last reservation. An empty, paused or ineligible repository gives up its unclaimed slot. Another repository can receive work in the same polling pass.

Install each repository and bind its stable workspace and repository IDs. Save the pool configuration outside every checkout. Configure the following fields with the actual installed IDs and absolute paths.

```json
{
  "version": 1,
  "workspace_id": "engineering",
  "capacity": 6,
  "database": {"sqlite": "/srv/kiros/pool/engineering.sqlite"},
  "repositories": [
    {"repository_id": "api", "checkout": "/work/api", "runtime": "codex", "max_active": 2, "kinds": ["implement"]},
    {"repository_id": "web", "checkout": "/work/web", "runtime": "claude", "kinds": ["verify"], "mediated": true}
  ]
}
```

The SQLite database coordinates processes on one host. For multiple hosts use a shared PostgreSQL database, for example `"database":{"service":"kiros_pool"}`. A `dsn_env` reference is also supported. Each PostgreSQL-backed registry and its pool must share the same database instance. Enrollment writes its instance ID in the registry and a companion file named after the service configuration with the suffix `.binding.json`. Install that file beside the configuration on each dispatcher host. Each connection checks the bound database identity before issuing slots. Use the same capacity and repository membership on all schedulers. Per-host checkout paths, credentials and executable paths may differ. The dispatcher rejects disagreeing capacity or membership for an existing workspace. The database supplies the clock and serializes each admission under the workspace lock.

For each hosted client add its enrolled `principal` and a `token_env` naming a credential environment variable specific to that repository. The CLI uses that variable for RPC and artifact transfers. Set up each worker's checkout with the hosted registry URL separately. A configured `state_root` selects an explicit installed binding. On the authoritative registry machine the state root points to the registry itself. For private offline commands configure `argv` as an argument array and enable `mediated` where kernel isolation is supported. Repo-local role, capability and budget grants still govern the work.

```sh
kiros pool enroll --config /etc/kiros/pool.json
kiros pool once --config /etc/kiros/pool.json
kiros pool loop --config /etc/kiros/pool.json --poll-seconds 2
kiros pool status --config /etc/kiros/pool.json
```

Run enrollment on the authoritative registry hosts. Each host can select its members with repeated `--repository <id>` options. Drain existing unpooled leases first. Enrollment records the workspace in the registry and the coordinator. Admission begins after all members have enrolled. An enrolled registry checks the short-lived `pool_ticket` on claim, binds it to the authenticated principal, repository, work and generation, and checks its validity again on leased writes. This applies when a caller invokes `work.claim` directly. Scheduler output and audit history expose repository IDs, work IDs and non-redeemable slot identifiers.

One loop processes one unit at a time. Start more loop processes to consume the desired parallelism. `once` returns the selected repository, run, work ID and outcome. When no unit starts, inspect the reported status and unavailable repository IDs. `status` shows occupancy, enrollment, the most recently attempted repository and the last 25 reservation, work, release or administrative events.

`pool pause` stops new reservations and lets existing workers drain. `pool cancel` also revokes existing tickets, so their workers lose authority on the next leased command or heartbeat. `pool resume` reopens admission. A revoked slot stays occupied while its old worker may still be alive. After a successful release or expiry another worker can use it. A reservation that was never claimed expires after 30 seconds. A claimed slot is refreshed with its 90-second repository lease and expires after 100 seconds without renewal. A crashed dispatcher leaves the cursor, active reservations and audit history in the coordination database.

## Keep the Git baseline available

Admission retains the exact base in a private Git ref. A target force-push and normal Git garbage collection can proceed while an offline worker still needs that base. Candidate publication adds separate private refs. An operator can inspect or release them after the run is terminal, its retention window has elapsed, and dependent verifiers and unfinished deliveries have released their claims.

```sh
kiros material release --run RUN_ID
kiros material release --run RUN_ID --apply
```

The first command lists the eligible private refs and outstanding reasons. The second compares their OIDs and removes them in one Git ref transaction. The registry records retirement and retains the historical subject IDs and receipts. Garbage collection follows Git's normal reachability rules. For hosted storage run the command on the authoritative machine with its installed checkout and `--state-root <registry-directory>`.
