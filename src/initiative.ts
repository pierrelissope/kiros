import type { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { type Dependency, dependencies, setDependencies } from "./dependencies";
import { required } from "./project";

type Member = {
	key: string;
	intent: string;
	acceptance: string;
	check?: string;
	waitsFor: Dependency[];
};

export type AcceptanceScenario = {
	criterion: string;
	expected: string;
	command: string;
	member?: string;
};

type Graph = {
	title: string;
	coordinator: string;
	target: string;
	members: Member[];
	scenarios?: AcceptanceScenario[];
};
type Revision = { revision: number; graph: string; approval: string | null };
type Assignment = { key: string; objective: string };

function parseGraph(value: unknown): Graph {
	if (!value || typeof value !== "object" || Array.isArray(value))
		throw Error("Provide an initiative graph.");
	const p = value as Record<string, unknown>;
	if (!Array.isArray(p.members) || !p.members.length)
		throw Error("Provide at least one initiative member.");
	const members: Member[] = p.members.map((item) => {
		const key = required(item?.key, "member key");
		if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,80}$/.test(key))
			throw Error("Invalid member key.");
		return {
			key,
			intent: required(item.intent, "member intent"),
			acceptance: required(item.acceptance, "member acceptance criteria"),
			...(item.check !== undefined && {
				check: required(item.check, "member acceptance check"),
			}),
			waitsFor: dependencies(item.waitsFor ?? []),
		};
	});
	members.sort((a, b) => a.key.localeCompare(b.key));
	const all = new Map(members.map((member) => [member.key, member]));
	if (all.size !== members.length)
		throw Error("Duplicate initiative member key.");
	const visiting = new Set<string>();
	const checked = new Set<string>();
	function visit(key: string) {
		if (checked.has(key)) return;
		if (visiting.has(key)) throw Error("Initiative dependency cycle.");
		const member = all.get(key);
		if (!member) throw Error(`Unknown initiative member: ${key}`);
		visiting.add(key);
		for (const prerequisite of member.waitsFor) visit(prerequisite.id);
		visiting.delete(key);
		checked.add(key);
	}
	for (const member of members) visit(member.key);
	const target = required(p.target, "target branch");
	if (
		Bun.spawnSync(["git", "check-ref-format", `refs/heads/${target}`], {
			stdout: "ignore",
			stderr: "ignore",
		}).exitCode !== 0
	)
		throw Error("Choose a valid target branch.");
	if (p.scenarios !== undefined && !Array.isArray(p.scenarios))
		throw Error("Target acceptance scenarios must be an array.");
	const scenarios = Array.isArray(p.scenarios)
		? p.scenarios.map((scenario) => {
				const member =
					scenario?.member === undefined
						? undefined
						: required(scenario.member, "affected member key");
				if (member && !all.has(member))
					throw Error(`Unknown acceptance scenario member: ${member}`);
				return {
					criterion: required(
						scenario?.criterion,
						"original acceptance criterion",
					),
					expected: required(scenario.expected, "expected target behavior"),
					command: required(scenario.command, "acceptance command"),
					...(member && { member }),
				};
			})
		: undefined;
	return {
		title: required(p.title, "initiative title"),
		coordinator: required(p.coordinator, "initiative coordinator"),
		target,
		members,
		...(scenarios && { scenarios }),
	};
}

function affected(current: Graph, previous: Graph | undefined) {
	const former = new Map(
		previous?.members.map((member) => [member.key, member]),
	);
	const changed = new Set(
		current.members
			.filter(
				(member) =>
					current.target !== previous?.target ||
					JSON.stringify(member) !== JSON.stringify(former.get(member.key)),
			)
			.map(({ key }) => key),
	);
	let size = -1;
	while (size !== changed.size) {
		size = changed.size;
		for (const member of current.members)
			if (member.waitsFor.some((edge) => changed.has(edge.id)))
				changed.add(member.key);
	}
	return changed;
}

export class Initiatives {
	constructor(private db: Database) {
		db.exec(`CREATE TABLE IF NOT EXISTS initiatives(
			id TEXT PRIMARY KEY, request TEXT NOT NULL UNIQUE REFERENCES intake_requests(id)
		);
		CREATE TABLE IF NOT EXISTS initiative_revisions(
			initiative TEXT NOT NULL REFERENCES initiatives(id), revision INTEGER NOT NULL,
			graph TEXT NOT NULL, approval TEXT, PRIMARY KEY(initiative,revision)
		);
		CREATE TABLE IF NOT EXISTS initiative_assignments(
			initiative TEXT NOT NULL, revision INTEGER NOT NULL, key TEXT NOT NULL,
			objective TEXT NOT NULL REFERENCES objectives(id), PRIMARY KEY(initiative,revision,key),
			FOREIGN KEY(initiative,revision) REFERENCES initiative_revisions(initiative,revision)
		);
		CREATE INDEX IF NOT EXISTS initiative_assigned_objectives ON initiative_assignments(objective);
		CREATE TABLE IF NOT EXISTS initiative_events(
			number INTEGER PRIMARY KEY, initiative TEXT NOT NULL REFERENCES initiatives(id),
			kind TEXT NOT NULL, objective TEXT, detail TEXT NOT NULL
		);
		CREATE INDEX IF NOT EXISTS initiative_event_cursor ON initiative_events(initiative,number);
		CREATE TRIGGER IF NOT EXISTS initiative_objective_state AFTER UPDATE OF status ON objectives
		WHEN old.status<>new.status BEGIN
			INSERT INTO initiative_events(initiative,kind,objective,detail)
			SELECT a.initiative,'status',new.id,new.status FROM initiative_assignments a
			WHERE a.objective=new.id AND a.revision=(
				SELECT max(revision) FROM initiative_revisions WHERE initiative=a.initiative AND approval IS NOT NULL
			);
		END;
		CREATE TRIGGER IF NOT EXISTS initiative_review_saved AFTER INSERT ON results BEGIN
			INSERT INTO initiative_events(initiative,kind,objective,detail)
			SELECT a.initiative,'review',new.objective,new.number FROM initiative_assignments a
			WHERE a.objective=new.objective AND a.revision=(
				SELECT max(revision) FROM initiative_revisions WHERE initiative=a.initiative AND approval IS NOT NULL
			);
		END;
		CREATE TRIGGER IF NOT EXISTS initiative_decision_opened AFTER INSERT ON inbox
		WHEN new.kind='decision' BEGIN
			INSERT INTO initiative_events(initiative,kind,objective,detail)
			SELECT a.initiative,'decision',new.objective,new.ref FROM initiative_assignments a
			WHERE a.objective=new.objective AND a.revision=(
				SELECT max(revision) FROM initiative_revisions WHERE initiative=a.initiative AND approval IS NOT NULL
			);
		END;
		CREATE TRIGGER IF NOT EXISTS initiative_decision_changed AFTER UPDATE OF answer,resolution ON inbox
		WHEN new.kind='decision' AND (new.answer IS NOT old.answer OR new.resolution IS NOT old.resolution) BEGIN
			INSERT INTO initiative_events(initiative,kind,objective,detail)
			SELECT a.initiative,'decision_changed',new.objective,new.ref FROM initiative_assignments a
			WHERE a.objective=new.objective AND a.revision=(
				SELECT max(revision) FROM initiative_revisions WHERE initiative=a.initiative AND approval IS NOT NULL
			);
		END;`);
	}

	events(p: Record<string, unknown>) {
		const id = required(p.id, "initiative id");
		this.get(id);
		const after = p.after ?? 0;
		if (typeof after !== "number" || !Number.isSafeInteger(after) || after < 0)
			throw Error("Use a non-negative event cursor.");
		return this.db
			.query(
				"SELECT number,kind,objective,detail FROM initiative_events WHERE initiative=? AND number>? ORDER BY number LIMIT 100",
			)
			.all(id, after);
	}

	private revisions(id: string) {
		return this.db
			.query<Revision, [string]>(
				"SELECT revision,graph,approval FROM initiative_revisions WHERE initiative=? ORDER BY revision DESC",
			)
			.all(id);
	}

	assignments(id: string, revision: number) {
		return this.db
			.query<Assignment, [string, number]>(
				"SELECT key,objective FROM initiative_assignments WHERE initiative=? AND revision=? ORDER BY key",
			)
			.all(id, revision);
	}

	summaries() {
		const rows = this.db
			.query<
				{
					id: string;
					request: string;
					graph: string;
					approval: string | null;
					active: number | null;
				},
				[]
			>(`SELECT i.id, i.request, r.graph, r.approval,
			(SELECT max(revision) FROM initiative_revisions WHERE initiative=i.id AND approval IS NOT NULL) AS active
			FROM initiatives i JOIN initiative_revisions r ON r.initiative=i.id
			WHERE r.revision=(SELECT max(revision) FROM initiative_revisions WHERE initiative=i.id)
			ORDER BY i.rowid DESC`)
			.all();
		// Unchanged members can belong to several revisions. Only their latest assignment matters.
		const latest = this.db
			.query<Assignment & { initiative: string; revision: number }, []>(
				`SELECT initiative, key, objective, max(revision) AS revision FROM initiative_assignments
				GROUP BY initiative,key,objective ORDER BY initiative,key`,
			)
			.all();
		const byPlan = Map.groupBy(latest, (row) => row.initiative);
		return rows.map(({ id, request, graph, approval, active }) => {
			const { title, members } = JSON.parse(graph) as Graph;
			const assignments: Assignment[] = [];
			const superseded: string[] = [];
			for (const { key, objective, revision } of byPlan.get(id) ?? []) {
				if (revision === active) assignments.push({ key, objective });
				else superseded.push(objective);
			}
			return {
				id,
				request,
				title,
				pending: !approval,
				assignments,
				superseded,
				proposed: approval
					? []
					: members.map(({ key, intent, waitsFor }) => ({
							key,
							intent,
							waitsFor,
						})),
			};
		});
	}

	list() {
		return this.db
			.query<{ id: string }, []>(
				"SELECT id FROM initiatives ORDER BY rowid DESC",
			)
			.all()
			.map(({ id }) => this.get(id));
	}

	get(id: string) {
		const initiative = this.db
			.query<{ request: string }, [string]>(
				"SELECT request FROM initiatives WHERE id=?",
			)
			.get(id);
		if (!initiative) throw Error("Unknown initiative.");
		const revisions = this.revisions(id).map((row) => ({
			revision: row.revision,
			graph: JSON.parse(row.graph) as Graph,
			approval: row.approval,
			assignments: this.assignments(id, row.revision),
		}));
		return { id, ...initiative, revisions };
	}

	propose(p: Record<string, unknown>) {
		const id = required(p.id, "initiative id");
		const request = required(p.request, "request id");
		const graph = JSON.stringify(parseGraph(p.graph));
		return this.db
			.transaction(() => {
				const stored = this.db
					.query<{ kind: string; revision: number }, [string]>(
						"SELECT json_extract(route,'$.kind') AS kind,revision FROM intake_requests WHERE id=?",
					)
					.get(request);
				const previous = this.revisions(id)[0];
				if (
					!previous &&
					(stored?.kind !== "initiative" ||
						stored.revision !== p.requestRevision)
				)
					throw Error(
						"Read the current initiative request route before proposing a graph.",
					);
				this.db
					.query(
						"INSERT INTO initiatives(id,request) VALUES(?,?) ON CONFLICT(id) DO NOTHING",
					)
					.run(id, request);
				if (this.get(id).request !== request)
					throw Error("Initiative already belongs to a different request.");
				if (previous?.graph === graph) return this.get(id);
				if ((previous?.revision ?? 0) !== p.revision)
					throw Error("Initiative changed. Read the current revision.");
				this.db
					.query(
						"INSERT INTO initiative_revisions(initiative,revision,graph) VALUES(?,?,?)",
					)
					.run(id, (previous?.revision ?? 0) + 1, graph);
				this.db
					.query(
						"INSERT INTO initiative_events(initiative,kind,detail) VALUES(?,'proposed',?)",
					)
					.run(id, (previous?.revision ?? 0) + 1);
				return this.get(id);
			})
			.immediate();
	}

	approve(
		p: Record<string, unknown>,
		add: (params: { id: string; intent: string; source?: string }) => unknown,
	) {
		const id = required(p.id, "initiative id");
		const evidence = required(p.evidence, "operator approval evidence");
		return this.db
			.transaction(() => {
				const [proposed, ...history] = this.get(id).revisions;
				if (!proposed || proposed.revision !== p.revision)
					throw Error("Initiative changed. Approve the current revision.");
				if (proposed.approval) {
					if (proposed.approval !== evidence)
						throw Error("This revision already has an approval.");
					return this.get(id);
				}
				const previous = history.find((revision) => revision.approval);
				const changed = affected(proposed.graph, previous?.graph);
				const prior = new Map(
					previous?.assignments.map(({ key, objective }) => [key, objective]),
				);
				const next = new Map<string, string>();
				for (const member of proposed.graph.members) {
					const source = prior.get(member.key);
					const objective = changed.has(member.key)
						? `initiative-${createHash("sha256")
								.update(JSON.stringify([id, proposed.revision, member.key]))
								.digest("hex")}`
						: (source as string);
					if (changed.has(member.key))
						add({
							id: objective,
							intent: `${member.intent}\n\nAcceptance criteria: ${member.acceptance}`,
							source,
						});
					next.set(member.key, objective);
					this.db
						.query("INSERT INTO initiative_assignments VALUES(?,?,?,?)")
						.run(id, proposed.revision, member.key, objective);
				}
				for (const member of proposed.graph.members.filter(({ key }) =>
					changed.has(key),
				))
					setDependencies(
						this.db,
						next.get(member.key) as string,
						dependencies(
							member.waitsFor.map((edge) => ({
								id: next.get(edge.id),
								when: edge.when,
							})),
						),
					);
				this.db
					.query(
						"UPDATE initiative_revisions SET approval=? WHERE initiative=? AND revision=?",
					)
					.run(evidence, id, proposed.revision);
				this.db
					.query(
						"INSERT INTO initiative_events(initiative,kind,detail) VALUES(?,'approved',?)",
					)
					.run(id, proposed.revision);
				return this.get(id);
			})
			.immediate();
	}

	assignment(objective: string) {
		return this.db
			.query<
				{ initiative: string; revision: number },
				[string]
			>(`SELECT a.initiative,a.revision
			FROM initiative_assignments a WHERE a.objective=? AND a.revision=(
				SELECT max(revision) FROM initiative_revisions WHERE initiative=a.initiative AND approval IS NOT NULL
			)`)
			.get(objective);
	}

	targetOf(objective: string) {
		return this.db
			.query<
				{ target: string },
				[string]
			>(`SELECT json_extract(r.graph,'$.target') AS target
			FROM initiative_assignments a JOIN initiative_revisions r
			ON r.initiative=a.initiative AND r.revision=a.revision
			WHERE a.objective=? AND r.revision=(
				SELECT max(revision) FROM initiative_revisions WHERE initiative=a.initiative AND approval IS NOT NULL
			)`)
			.get(objective)?.target;
	}

	hasAssignment(objective: string) {
		return !!this.db
			.query("SELECT 1 FROM initiative_assignments WHERE objective=?")
			.get(objective);
	}

	isSuperseded(objective: string) {
		return !!this.db
			.query(`SELECT 1 FROM initiative_assignments a
			WHERE a.objective=? AND NOT EXISTS (
				SELECT 1 FROM initiative_assignments active
				WHERE active.initiative=a.initiative AND active.objective=a.objective AND active.revision=(
					SELECT max(revision) FROM initiative_revisions WHERE initiative=a.initiative AND approval IS NOT NULL
				)
			)`)
			.get(objective);
	}
}
