import type { Database } from "bun:sqlite";
import { createHash } from "node:crypto";

type Role = "triage" | "coordinator" | "review";
type Session = {
	role: Role;
	subject: string;
	revision: number;
	objective: string;
	runtime: "codex" | "claude";
	authorizeWork: number;
};

const handoffs: Record<Role, string> = {
	triage:
		"Read request.get for this request. Investigate with project.inspect, objective.list, previous deliveries and the checkout. Submit request.completeTriage with id, revision, route and graph if applicable. Read private files in place from the request manifest. Extract explicit requirements and prior decisions only when supported by the original prose, and put them in route.requirements and route.decisions. Give each route concrete evidence. Keep an unresolved product question pending and preserve the original request.",
	coordinator:
		"Read initiative.get for this initiative. Process initiative.events after the saved cursor, then call initiative.advance with id, revision and cursor. Wait with kiros initiative-wait ID AFTER. Use only permissions already recorded by the operator. Report blockers with evidence and continue eligible work.",
	review:
		"Read review.checkout with id and result from this terminal. Inspect the returned isolated checkout, original requirements, saved result and evidence. Call review.submit with id, result, digest, verdict, evidence and any findings. A passing verdict requires independent evidence from the reviewed content.",
};

export class WorkflowSessions {
	constructor(private db: Database) {
		db.exec(`CREATE TABLE IF NOT EXISTS workflow_sessions(
			role TEXT NOT NULL, subject TEXT NOT NULL, revision INTEGER NOT NULL,
			objective TEXT NOT NULL UNIQUE REFERENCES objectives(id), runtime TEXT NOT NULL,
			authorizeWork INTEGER NOT NULL, PRIMARY KEY(role,subject,revision)
		);
		CREATE TABLE IF NOT EXISTS workflow_grants(
			initiative TEXT NOT NULL, revision INTEGER NOT NULL, runtime TEXT NOT NULL,
			members INTEGER NOT NULL, reviews INTEGER NOT NULL,
			PRIMARY KEY(initiative,revision),
			FOREIGN KEY(initiative,revision) REFERENCES initiative_revisions(initiative,revision)
		);
		CREATE TABLE IF NOT EXISTS workflow_cursors(
			objective TEXT PRIMARY KEY REFERENCES workflow_sessions(objective), position INTEGER NOT NULL
		);
		CREATE TABLE IF NOT EXISTS workflow_target_heads(
			initiative TEXT PRIMARY KEY REFERENCES initiatives(id), commitHash TEXT NOT NULL
		);
		CREATE TABLE IF NOT EXISTS workflow_progress(
			objective TEXT PRIMARY KEY REFERENCES workflow_sessions(objective), data TEXT NOT NULL
		);
		CREATE TRIGGER IF NOT EXISTS initiative_capacity_available AFTER UPDATE OF status ON objectives
		WHEN old.status IN ('queued','active') AND new.status IN ('ready','done','stopped','deleted')
		AND NOT EXISTS(SELECT 1 FROM workflow_sessions w WHERE w.objective=new.id AND w.role='coordinator') BEGIN
			INSERT INTO initiative_events(initiative,kind,detail)
			SELECT w.subject,'capacity','A project work slot was released' FROM workflow_sessions w
			JOIN objectives coordinator ON coordinator.id=w.objective
			WHERE w.role='coordinator' AND coordinator.status='active';
		END;`);
	}

	grant(id: string, revision: number) {
		return this.db
			.query<
				{
					runtime: "codex" | "claude";
					members: number;
					reviews: number;
				},
				[string, number]
			>(
				"SELECT runtime,members,reviews FROM workflow_grants WHERE initiative=? AND revision=?",
			)
			.get(id, revision);
	}

	authorize(
		id: string,
		revision: number,
		runtime: unknown,
		members: boolean,
		reviews: boolean,
	) {
		const selected = runtime ?? "codex";
		if (selected !== "codex" && selected !== "claude")
			throw Error("Choose Codex or Claude.");
		const previous = this.grant(id, revision);
		if (previous && previous.runtime !== selected)
			throw Error("Use the recorded runtime for this approved graph.");
		this.db
			.query(`INSERT INTO workflow_grants VALUES(?,?,?,?,?)
			ON CONFLICT(initiative,revision) DO UPDATE SET
				members=max(members,excluded.members),reviews=max(reviews,excluded.reviews)`)
			.run(id, revision, selected, Number(members), Number(reviews));
		if (
			!previous ||
			(members && !previous.members) ||
			(reviews && !previous.reviews)
		)
			this.db
				.query(
					"INSERT INTO initiative_events(initiative,kind,detail) VALUES(?,'authorization',?)",
				)
				.run(id, revision);
		return this.grant(id, revision);
	}

	cursor(objective: string) {
		return (
			this.db
				.query<{ position: number }, [string]>(
					"SELECT position FROM workflow_cursors WHERE objective=?",
				)
				.get(objective)?.position ?? 0
		);
	}

	saveCursor(objective: string, position: number) {
		this.db
			.query(`INSERT INTO workflow_cursors VALUES(?,?)
			ON CONFLICT(objective) DO UPDATE SET position=max(position,excluded.position)`)
			.run(objective, position);
	}

	observeTarget(id: string, commit: string) {
		this.db
			.transaction(() => {
				const changed = this.db
					.query(`INSERT INTO workflow_target_heads VALUES(?,?)
				ON CONFLICT(initiative) DO UPDATE SET commitHash=excluded.commitHash WHERE commitHash<>excluded.commitHash`)
					.run(id, commit);
				if (changed.changes)
					this.db
						.query(
							"INSERT INTO initiative_events(initiative,kind,detail) VALUES(?,'target',?)",
						)
						.run(id, commit);
			})
			.immediate();
	}

	progress(objective: string) {
		const row = this.db
			.query<{ data: string }, [string]>(
				"SELECT data FROM workflow_progress WHERE objective=?",
			)
			.get(objective);
		return row ? JSON.parse(row.data) : [];
	}

	saveProgress(objective: string, value: unknown) {
		this.db
			.query(`INSERT INTO workflow_progress VALUES(?,?)
			ON CONFLICT(objective) DO UPDATE SET data=excluded.data`)
			.run(objective, JSON.stringify(value));
	}

	lastReviewAuthorization(id: string) {
		return this.db
			.query<Session, [string]>(
				"SELECT * FROM workflow_sessions WHERE role='review' AND subject=? AND authorizeWork=1 ORDER BY revision DESC LIMIT 1",
			)
			.get(id);
	}

	reviewSlotsInUse() {
		return (
			this.db
				.query<{ count: number }, []>(`SELECT count(*) AS count FROM (
			SELECT w.revision AS result FROM workflow_sessions w
			JOIN objectives session ON session.id=w.objective
			JOIN objectives subject ON subject.id=w.subject
			WHERE w.role='review' AND session.status IN ('queued','active') AND subject.status='ready'
			AND w.revision=(SELECT max(number) FROM results WHERE objective=w.subject)
			UNION
			SELECT i.result FROM independent_reviews i JOIN results r ON r.number=i.result
			JOIN objectives subject ON subject.id=r.objective WHERE i.verdict IS NULL AND subject.status='ready'
			AND i.result=(SELECT max(number) FROM results WHERE objective=r.objective)
		)`)
				.get()?.count ?? 0
		);
	}

	find(role: Role, subject: string, revision = 0) {
		return this.db
			.query<Session, [Role, string, number]>(
				"SELECT * FROM workflow_sessions WHERE role=? AND subject=? AND revision=?",
			)
			.get(role, subject, revision);
	}

	fromTerminal(address: string | undefined) {
		if (!address) return null;
		return this.db
			.query<Session, [string]>(`SELECT w.* FROM workflow_sessions w
			JOIN owners o ON o.objective=w.objective WHERE o.address=? AND o.retired=0`)
			.get(address);
	}

	forObjective(objective: string) {
		return this.db
			.query<Session, [string]>(
				"SELECT * FROM workflow_sessions WHERE objective=?",
			)
			.get(objective);
	}

	create(
		role: Role,
		subject: string,
		revision: number,
		runtime: unknown,
		authorizeWork: boolean,
		add: (id: string, intent: string) => unknown,
	) {
		const selected = runtime ?? "codex";
		if (selected !== "codex" && selected !== "claude")
			throw Error("Choose Codex or Claude.");
		return this.db
			.transaction(() => {
				const previous = this.find(role, subject, revision);
				if (previous) {
					if (
						previous.runtime !== selected ||
						!!previous.authorizeWork !== authorizeWork
					)
						throw Error(
							"This workflow already has a different launch authorization.",
						);
					return previous;
				}
				const id = `${role}-${createHash("sha256")
					.update(JSON.stringify([subject, revision]))
					.digest("hex")}`;
				add(id, `${role} for ${subject}`);
				this.db
					.query("INSERT INTO workflow_sessions VALUES(?,?,?,?,?,?)")
					.run(role, subject, revision, id, selected, Number(authorizeWork));
				const saved = this.find(role, subject, revision);
				if (!saved) throw Error("Workflow session reservation was not saved.");
				return saved;
			})
			.immediate();
	}

	terminal(session: Session) {
		return this.db
			.query<{ address: string | null }, [string]>(
				"SELECT address FROM owners WHERE objective=? AND retired=0 ORDER BY rowid DESC LIMIT 1",
			)
			.get(session.objective)?.address;
	}

	checkTerminal(session: Session, address: string | undefined) {
		if (!address || this.terminal(session) !== address)
			throw Error(
				`Only the assigned ${session.role} terminal can perform this transition.`,
			);
	}

	finish(session: Session) {
		this.db
			.query("UPDATE objectives SET status='done' WHERE id=?")
			.run(session.objective);
	}

	prompt(objective: string) {
		const session = this.forObjective(objective);
		if (!session) return undefined;
		const playbook = `kiros-${session.role}`;
		return `You own Kiros ${session.role} session ${objective}. Read kiros show ${objective} and follow the file printed by kiros playbook ${playbook}, plus the runtime adapter and project memory. Subject id: ${JSON.stringify(session.subject)}. Subject revision: ${session.revision}. ${handoffs[session.role]} This is an internal role session. Use its role methods and do not call objective.plan or objective.finish for this session. On handoff read the same durable record before acting. Report routine status without notifying the operator. Do not spend or cross an approval boundary without recorded authorization.`;
	}
}
