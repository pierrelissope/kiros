import type { Database } from "bun:sqlite";
import { required } from "./project";

const defaultCapacity = { total: 3, review: 1 };
type Ticket = {
	objective: string;
	runtime: "codex" | "claude";
	mode: "manual" | "unattended";
	state: "held" | "queued" | "claimed" | "launched";
	error: string | null;
};

export class Dispatch {
	constructor(private db: Database) {
		db.exec(`CREATE TABLE IF NOT EXISTS orchestration_capacity(
			id INTEGER PRIMARY KEY CHECK(id=1), total INTEGER NOT NULL, review INTEGER NOT NULL
		);
		CREATE TABLE IF NOT EXISTS orchestration_dispatch(
			objective TEXT PRIMARY KEY REFERENCES objectives(id), runtime TEXT NOT NULL,
			mode TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'queued', error TEXT
		);`);
	}

	policy() {
		return (
			this.db
				.query<typeof defaultCapacity, []>(
					"SELECT total,review FROM orchestration_capacity WHERE id=1",
				)
				.get() ?? defaultCapacity
		);
	}

	configure(p: Record<string, unknown>) {
		const { total, review } = p;
		if (
			typeof total !== "number" ||
			!Number.isSafeInteger(total) ||
			total < 2 ||
			typeof review !== "number" ||
			!Number.isSafeInteger(review) ||
			review < 1 ||
			review >= total
		)
			throw Error(
				"Choose a positive review reserve and at least one author slot.",
			);
		return this.db
			.transaction(() => {
				const current = this.policy();
				const previous = p.previous as
					| Partial<typeof defaultCapacity>
					| undefined;
				if (
					previous?.total !== current.total ||
					previous.review !== current.review
				)
					throw Error("Capacity changed. Read the current policy.");
				this.db
					.query(
						"INSERT INTO orchestration_capacity VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET total=excluded.total,review=excluded.review",
					)
					.run(total, review);
				return this.policy();
			})
			.immediate();
	}

	private ticket(id: string) {
		return this.db
			.query<Ticket, [string]>(
				"SELECT * FROM orchestration_dispatch WHERE objective=?",
			)
			.get(id);
	}

	private authorCount() {
		return (
			this.db
				.query<
					{ count: number },
					[]
				>(`SELECT count(*) AS count FROM objectives o
			WHERE o.status IN ('queued','active')
			AND NOT EXISTS(SELECT 1 FROM workflow_sessions w WHERE w.objective=o.id AND w.role IN ('coordinator','review'))
			AND NOT EXISTS(SELECT 1 FROM workflow_sessions w JOIN inbox i ON i.objective=w.objective
				WHERE w.objective=o.id AND w.role='triage' AND i.kind='decision' AND i.answer IS NULL)
			AND (
				EXISTS(SELECT 1 FROM orchestration_dispatch d WHERE d.objective=o.id AND d.state='claimed')
				OR EXISTS(SELECT 1 FROM owners a WHERE a.objective=o.id AND a.retired=0 AND a.attempted=1)
			)`)
				.get()?.count ?? 0
		);
	}

	status(check: (id: string) => string | null) {
		const policy = this.policy();
		const authors = this.authorCount();
		const tickets = this.db
			.query<Ticket, []>(
				"SELECT d.* FROM orchestration_dispatch d JOIN objectives o ON o.id=d.objective WHERE o.status IN ('queued','active') ORDER BY d.rowid",
			)
			.all()
			.map((ticket) => ({
				...ticket,
				blocked:
					this.reason(ticket, check) ??
					(ticket.state === "queued" && authors >= policy.total - policy.review
						? "Author capacity is full. Review capacity is reserved."
						: null),
			}));
		return { ...policy, authors, availability: "unknown", tickets };
	}

	private reason(ticket: Ticket, check: (id: string) => string | null) {
		if (ticket.state === "held")
			return "Launch this objective explicitly after requeueing.";
		if (ticket.mode === "unattended")
			return "No supported no-overage safeguard is available. Approve a manual launch.";
		if (ticket.state === "launched") return null;
		return check(ticket.objective) ?? ticket.error;
	}

	hold(id: string, assigned: boolean) {
		if (this.ticket(id)?.state === "claimed")
			throw Error(
				"A launch is in progress. Check the owner before requeueing.",
			);
		if (assigned)
			this.db
				.query(`INSERT INTO orchestration_dispatch(objective,runtime,mode,state)
				VALUES(?,'codex','manual','held') ON CONFLICT(objective) DO UPDATE SET state='held',error=NULL`)
				.run(id);
		else
			this.db
				.query("DELETE FROM orchestration_dispatch WHERE objective=?")
				.run(id);
	}

	enqueue(p: Record<string, unknown>, explicit = false) {
		const id = required(p.id, "objective id");
		const runtime = p.runtime ?? "codex";
		const mode = p.mode ?? "manual";
		if (runtime !== "codex" && runtime !== "claude")
			throw Error("Choose codex or claude.");
		if (mode !== "manual" && mode !== "unattended")
			throw Error("Choose manual or unattended.");
		return this.db
			.transaction(() => {
				const prior = this.ticket(id);
				if (!prior)
					this.db
						.query(
							"INSERT INTO orchestration_dispatch(objective,runtime,mode) VALUES(?,?,?)",
						)
						.run(id, runtime, mode);
				else if (prior.state === "held") {
					if (explicit)
						this.db
							.query(
								"UPDATE orchestration_dispatch SET runtime=?,mode=?,state='queued' WHERE objective=?",
							)
							.run(runtime, mode, id);
				} else if (
					prior.state === "queued" &&
					prior.mode === "unattended" &&
					mode === "manual"
				)
					this.db
						.query(
							"UPDATE orchestration_dispatch SET runtime=?,mode=? WHERE objective=?",
						)
						.run(runtime, mode, id);
				else if (prior.runtime !== runtime || prior.mode !== mode)
					throw Error("Objective already has a different dispatch request.");
				return this.ticket(id);
			})
			.immediate();
	}

	run(
		p: Record<string, unknown>,
		check: (id: string) => string | null,
		launch: (id: string, runtime: Ticket["runtime"]) => unknown,
	) {
		const only =
			p.id === undefined ? undefined : required(p.id, "objective id");
		const ticket = this.db
			.transaction(() => {
				const policy = this.policy();
				const available = this.authorCount() < policy.total - policy.review;
				const queued = this.db
					.query<Ticket, []>(`SELECT d.* FROM orchestration_dispatch d
				JOIN objectives o ON o.id=d.objective
				WHERE o.status IN ('queued','active') ORDER BY d.rowid`)
					.all();
				const match = queued.find(
					(item) =>
						(!only || item.objective === only) &&
						item.mode === "manual" &&
						(item.state === "claimed" ||
							(item.state === "queued" && available)) &&
						(only || !item.error) &&
						!check(item.objective),
				);
				if (!match) return null;
				this.db
					.query(
						"UPDATE orchestration_dispatch SET state='claimed',error=NULL WHERE objective=?",
					)
					.run(match.objective);
				return match;
			})
			.immediate();
		if (!ticket) return { objective: null, ...this.status(check) };
		try {
			const owner = launch(ticket.objective, ticket.runtime);
			this.db
				.query(
					"UPDATE orchestration_dispatch SET state='launched',error=NULL WHERE objective=?",
				)
				.run(ticket.objective);
			return { objective: ticket.objective, owner };
		} catch (error) {
			this.db
				.query(
					`UPDATE orchestration_dispatch SET error=?,state=CASE
						WHEN EXISTS(SELECT 1 FROM owners WHERE objective=orchestration_dispatch.objective AND retired=0 AND attempted=1)
						THEN 'claimed' ELSE 'queued' END WHERE objective=? AND state='claimed'`,
				)
				.run(
					error instanceof Error ? error.message : String(error),
					ticket.objective,
				);
			throw error;
		}
	}
}
