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
		"Read request.get for this request. Investigate with project.inspect, objective.list, previous deliveries and the checkout. Submit request.completeTriage with id, revision, route and graph if applicable. Give each route concrete evidence. Keep an unresolved product question pending and preserve the original request.",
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
		);`);
	}

	find(role: Role, subject: string, revision = 0) {
		return this.db
			.query<Session, [Role, string, number]>(
				"SELECT * FROM workflow_sessions WHERE role=? AND subject=? AND revision=?",
			)
			.get(role, subject, revision);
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
		return `You own Kiros ${session.role} session ${objective}. Read kiros show ${objective} and follow the file printed by kiros playbook ${playbook}, plus the runtime adapter and project memory. Subject id: ${JSON.stringify(session.subject)}. Subject revision: ${session.revision}. ${handoffs[session.role]} On handoff read the same durable record before acting. Report routine status without notifying the operator. Do not spend or cross an approval boundary without recorded authorization.`;
	}
}
