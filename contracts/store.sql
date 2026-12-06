-- Reference SQLite layout for a fresh v2 control plane.
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE repositories (
    workspace_id TEXT NOT NULL,
    repository_id TEXT NOT NULL,
    next_sequence INTEGER NOT NULL DEFAULT 1 CHECK (next_sequence > 0),
    PRIMARY KEY (workspace_id, repository_id)
);

CREATE TABLE resources (
    workspace_id TEXT NOT NULL,
    repository_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    resource_id TEXT NOT NULL,
    version INTEGER NOT NULL CHECK (version >= 1),
    document TEXT NOT NULL CHECK (json_valid(document)),
    PRIMARY KEY (workspace_id, repository_id, kind, resource_id),
    FOREIGN KEY (workspace_id, repository_id)
        REFERENCES repositories(workspace_id, repository_id)
);

CREATE TABLE objective_revisions (
    workspace_id TEXT NOT NULL,
    repository_id TEXT NOT NULL,
    objective_id TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK (revision >= 1),
    content TEXT NOT NULL CHECK (json_valid(content)),
    PRIMARY KEY (workspace_id, repository_id, objective_id, revision),
    FOREIGN KEY (workspace_id, repository_id)
        REFERENCES repositories(workspace_id, repository_id)
);

CREATE TABLE events (
    workspace_id TEXT NOT NULL,
    repository_id TEXT NOT NULL,
    sequence INTEGER NOT NULL CHECK (sequence > 0),
    kind TEXT NOT NULL,
    resource_id TEXT NOT NULL,
    resource_version INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    document TEXT NOT NULL CHECK (json_valid(document)),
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
    result TEXT NOT NULL CHECK (json_valid(result)),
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
    epoch INTEGER NOT NULL DEFAULT 0,
    holder TEXT,
    lease_expiry TEXT,
    data TEXT NOT NULL CHECK (json_valid(data)),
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
    bytes BLOB NOT NULL,
    PRIMARY KEY (workspace_id, repository_id, digest),
    FOREIGN KEY (workspace_id, repository_id)
        REFERENCES repositories(workspace_id, repository_id)
);

PRAGMA user_version = 2;
