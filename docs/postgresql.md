# Operate a PostgreSQL-backed factory

Two engineers can send the same approved shipment through different Kiros hosts and observe one delivery ID and one provider receipt. Every host handling a workspace and repository uses the same writable PostgreSQL database and protected repository binding. Clients, workers and extensions keep using the v2 HTTP/JSON contract.

## Set up the authority

1. Provision PostgreSQL 16 or newer and install Kiros with the `postgres` extra on every service host. From this source distribution, run `python -m pip install '.[postgres]'`. Allocate a database and service account to Kiros. First enrollment creates the `kiros_v2` schema and tables in a transaction. You can perform enrollment with a separate migration role, then grant the runtime role schema usage and table SELECT, INSERT, UPDATE and DELETE. Keep schema creation and object ownership under service administration.
2. In the authoritative Git checkout, apply the setup plan with a *local* authoritative binding. Configure remote clients with a *hosted* binding to the same workspace and repository IDs. Set the authority's private `state_root/postgres.json` **before the first registry operation**. Use exactly one connection reference. In the example below, `kiros_service` is a libpq service enrolled by the operator. Alternatively use `{"dsn_env":"KIROS_DATABASE_URL"}` and supply that variable in the service environment. The descriptor contains only the reference. Give credentials and file permissions to the controller identity and configure transport and identity verification through the service connection. [Setup and operator commands](operation.md)
3. Point each host's configured repository entry at the same scope, authoritative checkout and protected state directory. Start `kiros serve` behind one public HTTPS origin. Apply identical grants, provider enrollment and identity mappings across the hosts. Direct SQL access is reserved for the service and its administrators. Worker and user authorization happens at the Kiros boundary.
4. Send `contract.describe` to each host, then submit an objective through one and observe its event through the other. The first successful enrollment writes `postgres-bound.json` with the database instance ID. Keep this marker with the protected inputs. Each database connection checks the instance ID and schema version before reading or writing service state. A missing descriptor after enrollment, a different database instance, and a state root already containing SQLite ledgers all stop startup. An existing SQLite factory needs a separately planned migration. This release has no cross-engine history importer.

```json
{"service":"kiros_service"}
```

## Place shared data

| Storage | Files or records | Availability requirement |
| --- | --- | --- |
| PostgreSQL | Objective revisions, scoped projections and ACLs, receipts, cursors, events, lease generations, work state, immutable run inputs, evidence, artifact bytes, effects, controlled releases, GitHub draft and writer guards | All controllers and the workspace pool use one writable authority for their shared records. Failover must preserve committed receipts and provider guards. |
| Protected service filesystem | Installation binding, policy, pinned packs and their inputs, restore fence, optional local intake and campaign journals, provider mappings and registry identity marker | Mount one service-owned protected directory per repository, with coherent atomic rename and advisory file locks. Use one controlled writer for configuration and upgrades. Replica-local temporary worker directories are fine. |
| Authoritative Git repository | Base/candidate objects, retained refs, target-branch refs and any configured operator-owned clone | Every serving replica must resolve identical authoritative refs and retained objects. Share the service checkout with working Git locks or route this I/O through identical mount paths on the same authoritative filesystem. Keep registered runtime worktrees distinct. |
| Enrollment and upstream providers | Principal grants, credentials referenced by the host, provider-side environment or forge state | Keep one grant/mapping version active across hosts. Quiesce requests and dispatch before coordinated rotations. A provider outcome may outlive its issuing process. |

The supported multi-host topology requires the protected filesystem and Git authority in addition to PostgreSQL. Independent mutable checkouts or stale grant files can disagree about a candidate, policy or actor. Service owners control the entire database trust boundary. Artifact bytes count against PostgreSQL storage, including backups. The current transfer limit is 64 MiB per artifact. Size the database and run registry maintenance against the repository's retention policy.

## Concurrency and failure

Each registry transaction takes a transaction-scoped advisory lock for its workspace and repository. All hosts use the same domain reducer as the local SQLite implementation. The lock covers authorization-dependent reads, version checks, receipts, document updates and event numbering. Transactions in unrelated repository scopes can proceed concurrently. The controller reads the database clock after acquiring the scope lock, so worker lease and cursor decisions use one time source. Bounded lock wait failures return an unavailable result. Retry the original write with its original idempotency key and payload. PostgreSQL releases transaction locks when transactions end. [PostgreSQL locking](https://www.postgresql.org/docs/16/explicit-locking.html)

The delivery dispatcher reserves an effect in the registry before contacting a provider. The reference release provider serializes the previous-deployment comparison, content write and receipt inside a separate provider transaction. The forge adapter uses a durable target guard and records ambiguous sends for reconciliation. A restarted controller can read the original reservation and provider observation. Third-party adapters need durable provider lookup, idempotency and target preconditions to offer the same delivery guarantees. [Shipment and reconciliation](host-conformance.md)

When upgrading a PostgreSQL schema initialized before snapshot quotas were introduced, the migration owner can build the reader lookup index on the live table. New installations include it. Quotas apply on both versions. [Reader and cursor budgets](integration-contract.md)

```sql
CREATE INDEX CONCURRENTLY IF NOT EXISTS registry_cursor_reader
ON kiros_v2.registry_cursors (workspace_id, repository_id, principal, method, watermark);
```

## Back up and restore

1. Quiesce ingress, workers, reconciliation and provider dispatch across the deployment. Drain in-flight operations, record per-repository watermarks, and identify any provider effects awaiting observation. Keep upstream writers fenced through the backup boundary.
2. Protect the backup location and export the entire Kiros schema using a backup identity with access to every service table. At the same recovery point, snapshot the protected files and authoritative Git objects and retained refs listed above. Arrange separate service-managed recovery for grants, provider credentials and connection references. The `kiros registry export` and `registry restore` archive commands support SQLite and refuse PostgreSQL bindings.
3. On recovery, keep old controllers, provider workers and external writers fenced. Restore into an empty database with the expected role ownership. Restore the matching protected files, repository objects and `postgres-bound.json`, then create `restore-paused` in each restored repository's protected state root **before** starting a service process. A restored instance keeps the original database ID.
4. With ingress and dispatch still quiesced, verify installation pins, current grants, retained candidate objects and event watermarks. Reconcile restored reservations with actual deployments and forge receipts, including external changes after the backup point. If an outcome lacks an authoritative observation, keep that target fenced. On each authoritative binding, run `kiros registry resume` after that inventory. This rechecks executing and reconciling effects that exist in the restored ledger. Resume traffic after all scopes have passed.

```sh
umask 077
pg_dump --format=custom --schema=kiros_v2 --dbname='service=kiros_backup' --file=kiros.dump
pg_restore --single-transaction --exit-on-error --dbname='service=kiros_recovery' kiros.dump
```

The service names in these commands identify backup and recovery connections. PostgreSQL's native archive restores the transactional schema and its contents. Database-level roles and filesystem material have independent recovery procedures. [pg_dump](https://www.postgresql.org/docs/16/app-pgdump.html) · [pg_restore](https://www.postgresql.org/docs/16/app-pgrestore.html)

## Verify a deployment change locally

```sh
python -m pip install -e '.[postgres,dev]'
KIROS_TEST_POSTGRES=1 python -m unittest discover -s tests -p test_postgres.py -v
```

This suite creates an empty PostgreSQL 16 Docker container on an ephemeral loopback port and removes it on exit. It generates disposable credentials. It races first enrollment and objective submission, exercises ACL revocation and expiry, compares workspace slot reservations, checks ambiguous provider observations, performs a native dump and restore, and deploys a real artifact to the controlled release provider through two independent HTTP service processes. Both processes must observe the same delivery receipt and one committed effect.
