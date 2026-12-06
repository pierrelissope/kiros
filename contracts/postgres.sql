-- PostgreSQL 16+ initial migration. The controller applies this in the dedicated kiros_v2 schema.
CREATE TABLE repositories (
    workspace_id TEXT NOT NULL,
    repository_id TEXT NOT NULL,
    next_sequence BIGINT NOT NULL DEFAULT 1 CHECK (next_sequence > 0),
    PRIMARY KEY (workspace_id, repository_id)
);

CREATE TABLE resources (
    workspace_id TEXT NOT NULL,
    repository_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    resource_id TEXT NOT NULL,
    version BIGINT NOT NULL CHECK (version >= 1),
    document TEXT NOT NULL CHECK (document IS JSON),
    PRIMARY KEY (workspace_id, repository_id, kind, resource_id),
    FOREIGN KEY (workspace_id, repository_id)
        REFERENCES repositories(workspace_id, repository_id)
);

CREATE TABLE objective_revisions (
    workspace_id TEXT NOT NULL,
    repository_id TEXT NOT NULL,
    objective_id TEXT NOT NULL,
    revision BIGINT NOT NULL CHECK (revision >= 1),
    content TEXT NOT NULL CHECK (content IS JSON),
    PRIMARY KEY (workspace_id, repository_id, objective_id, revision),
    FOREIGN KEY (workspace_id, repository_id)
        REFERENCES repositories(workspace_id, repository_id)
);

CREATE TABLE events (
    workspace_id TEXT NOT NULL,
    repository_id TEXT NOT NULL,
    sequence BIGINT NOT NULL CHECK (sequence > 0),
    kind TEXT NOT NULL,
    resource_id TEXT NOT NULL,
    resource_version BIGINT NOT NULL,
    event_type TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    document TEXT NOT NULL CHECK (document IS JSON),
    PRIMARY KEY (workspace_id, repository_id, sequence),
    FOREIGN KEY (workspace_id, repository_id)
        REFERENCES repositories(workspace_id, repository_id)
);
CREATE INDEX events_by_resource
    ON events(workspace_id, repository_id, kind, resource_id, sequence);

CREATE TABLE operation_receipts (
    workspace_id TEXT NOT NULL,
    repository_id TEXT NOT NULL,
    principal_id TEXT NOT NULL,
    method TEXT NOT NULL,
    idempotency_key TEXT NOT NULL,
    input_digest TEXT NOT NULL,
    result TEXT NOT NULL CHECK (result IS JSON),
    PRIMARY KEY (workspace_id, repository_id, principal_id, method, idempotency_key),
    FOREIGN KEY (workspace_id, repository_id)
        REFERENCES repositories(workspace_id, repository_id)
);

CREATE TABLE work_queue (
    workspace_id TEXT NOT NULL,
    repository_id TEXT NOT NULL,
    work_id TEXT NOT NULL,
    run_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('ready','leased','waiting','finished','cancelled')),
    eligible_at TEXT NOT NULL,
    epoch BIGINT NOT NULL DEFAULT 0,
    holder TEXT,
    lease_expiry TEXT,
    data TEXT NOT NULL CHECK (data IS JSON),
    PRIMARY KEY (workspace_id, repository_id, work_id),
    FOREIGN KEY (workspace_id, repository_id)
        REFERENCES repositories(workspace_id, repository_id)
);
CREATE INDEX eligible_work ON work_queue(workspace_id, repository_id, state, eligible_at);

CREATE TABLE effects (
    workspace_id TEXT NOT NULL,
    repository_id TEXT NOT NULL,
    effect_id TEXT NOT NULL,
    delivery_id TEXT NOT NULL,
    operation_identity TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('pending','issuing','reconciling','confirmed','failed','cancelled')),
    last_observation TEXT,
    PRIMARY KEY (workspace_id, repository_id, effect_id),
    UNIQUE (workspace_id, repository_id, operation_identity),
    FOREIGN KEY (workspace_id, repository_id)
        REFERENCES repositories(workspace_id, repository_id)
);
CREATE TABLE immutable_inputs (
    workspace_id TEXT NOT NULL,
    repository_id TEXT NOT NULL,
    digest TEXT NOT NULL,
    bytes BYTEA NOT NULL,
    PRIMARY KEY (workspace_id, repository_id, digest),
    FOREIGN KEY (workspace_id, repository_id)
        REFERENCES repositories(workspace_id, repository_id)
);


CREATE TABLE IF NOT EXISTS visibility_epochs (
 workspace_id TEXT, repository_id TEXT, value BIGINT NOT NULL,
 PRIMARY KEY (workspace_id,repository_id)
);
CREATE TABLE IF NOT EXISTS visibility (
 workspace_id TEXT, repository_id TEXT, kind TEXT, resource_id TEXT, audience TEXT NOT NULL,
 PRIMARY KEY (workspace_id,repository_id,kind,resource_id)
);
CREATE TABLE IF NOT EXISTS objective_sources (
 workspace_id TEXT, repository_id TEXT, system TEXT, event_id TEXT, objective_id TEXT, submitted TEXT,
 PRIMARY KEY (workspace_id,repository_id,system,event_id)
);
CREATE TABLE IF NOT EXISTS registry_cursors (
 token TEXT PRIMARY KEY, workspace_id TEXT, repository_id TEXT, principal TEXT, grants TEXT,
 method TEXT, query TEXT, watermark BIGINT, items TEXT, expires DOUBLE PRECISION
);
CREATE INDEX IF NOT EXISTS registry_cursor_expiry ON registry_cursors(expires);
CREATE INDEX IF NOT EXISTS registry_cursor_reader ON registry_cursors(workspace_id,repository_id,principal,method,watermark);
CREATE UNIQUE INDEX IF NOT EXISTS event_cursor_position ON registry_cursors(
 workspace_id,repository_id,principal,grants,method,watermark
) WHERE method='event.list';

CREATE TABLE execution_state (
 workspace TEXT NOT NULL, repository TEXT NOT NULL, run TEXT NOT NULL, document TEXT NOT NULL CHECK (document IS JSON),
 PRIMARY KEY (workspace,repository,run)
);
CREATE TABLE artifact_content (
 workspace TEXT NOT NULL, repository TEXT NOT NULL, id TEXT NOT NULL, body BYTEA NOT NULL,
 PRIMARY KEY (workspace,repository,id)
);

-- These tables record provider observations outside registry transactions.
CREATE TABLE release_state(scope TEXT, target TEXT, deployment TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY(scope,target));
CREATE TABLE effect_log(scope TEXT, effect TEXT, receipt TEXT NOT NULL CHECK (receipt IS JSON), PRIMARY KEY(scope,effect));
CREATE TABLE forge_guards(target TEXT PRIMARY KEY, effect TEXT NOT NULL);
CREATE TABLE release_artifacts(scope TEXT, digest TEXT, body BYTEA NOT NULL, PRIMARY KEY(scope,digest));
CREATE TABLE github_draft(scope TEXT, effect TEXT, phase TEXT NOT NULL, PRIMARY KEY(scope,effect));
CREATE TABLE pool_workspace (
 workspace TEXT PRIMARY KEY, policy TEXT NOT NULL, cursor TEXT NOT NULL, paused INTEGER NOT NULL
);
CREATE TABLE pool_slot (
 workspace TEXT NOT NULL, ticket TEXT NOT NULL, repository TEXT NOT NULL, principal TEXT NOT NULL,
 expires DOUBLE PRECISION NOT NULL, work TEXT, generation INTEGER, revoked INTEGER NOT NULL,
 PRIMARY KEY(workspace,ticket)
);
CREATE TABLE pool_history (
 workspace TEXT NOT NULL, event_id TEXT NOT NULL, occurred DOUBLE PRECISION NOT NULL,
 slot TEXT NOT NULL, repository TEXT NOT NULL, work TEXT, action TEXT NOT NULL,
 PRIMARY KEY(workspace,event_id)
);
CREATE INDEX pool_history_by_time ON pool_history(workspace,occurred);
CREATE TABLE storage_version (
 singleton BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
 version INTEGER NOT NULL,
 instance_id UUID NOT NULL DEFAULT gen_random_uuid()
);
INSERT INTO storage_version (version) VALUES (1);
