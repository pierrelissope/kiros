import type { Database } from "bun:sqlite";
import type { PullRequests } from "./pull-requests";

export type Dependency = { id: string; when: string };

export function dependencies(value: unknown): Dependency[] {
	if (!Array.isArray(value)) throw Error("waitsFor must be an array.");
	const unique = new Map<string, Dependency>();
	for (const item of value) {
		const id = typeof item === "string" ? item : item?.id;
		const when = typeof item === "string" ? "ready" : item?.when;
		if (
			typeof id !== "string" ||
			!id ||
			typeof when !== "string" ||
			(!["ready", "done", "merged", "integrated"].includes(when) &&
				!/^signal:[A-Za-z0-9_-]{1,80}$/.test(when))
		)
			throw Error(
				"Use an objective ID or {id, when: 'ready', 'done', 'merged', 'integrated' or 'signal:NAME'}.",
			);
		unique.set(`${id}\0${when}`, { id, when });
	}
	return [...unique.entries()]
		.sort(([a], [b]) => (a < b ? -1 : 1))
		.map(([, edge]) => edge);
}

export function waitsFor(db: Database, id: string) {
	return db
		.query<Dependency, [string]>(
			"SELECT prerequisite AS id, condition AS 'when' FROM dependencies WHERE objective=? ORDER BY prerequisite,condition",
		)
		.all(id);
}

// Called under an immediate write transaction. No other client can add a reverse edge mid-check.
export function setDependencies(db: Database, id: string, edges: Dependency[]) {
	if (JSON.stringify(waitsFor(db, id)) === JSON.stringify(edges)) return;
	if (
		db.query("SELECT 1 FROM objectives WHERE id=? AND base IS NOT NULL").get(id)
	)
		throw Error("Cannot change dependencies after start.");
	if (db.query("SELECT 1 FROM signals WHERE objective=?").get(id))
		throw Error("Cannot change dependencies after emitting a signal.");
	db.query("DELETE FROM dependencies WHERE objective=?").run(id);
	for (const edge of edges) {
		if (
			!db
				.query("SELECT id FROM objectives WHERE id=? AND status!='deleted'")
				.get(edge.id)
		)
			throw Error(`Unknown prerequisite: ${edge.id}`);
		const cycle = db
			.query(`WITH RECURSIVE parents(id) AS (
			SELECT ? UNION SELECT prerequisite FROM dependencies JOIN parents ON objective=parents.id
		) SELECT 1 FROM parents WHERE id=?`)
			.get(edge.id, id);
		if (cycle) throw Error("Dependency cycle.");
		db.query(
			"INSERT INTO dependencies(objective,prerequisite,condition) VALUES(?,?,?)",
		).run(id, edge.id, edge.when);
	}
}

export function blockers(
	db: Database,
	edges: Dependency[],
	root: string,
	candidate: string,
	pullRequests: PullRequests,
	reviewBlocked?: (id: string, number: number) => boolean,
) {
	const blocked: string[] = [];
	const proofs: { id: string; when: string; proof: string }[] = [];
	for (const edge of edges) {
		const prerequisite = db
			.query<{ status: string; pending: number }, [string]>(
				`SELECT status, EXISTS(SELECT 1 FROM inbox WHERE objective=objectives.id AND kind='decision' AND answer IS NULL) AS pending
			FROM objectives WHERE id=?`,
			)
			.get(edge.id);
		const stopped =
			prerequisite?.status === "stopped"
				? `${edge.id}: prerequisite is stopped`
				: null;
		if (prerequisite?.pending) {
			blocked.push(stopped ?? `${edge.id}: decision pending`);
			continue;
		}
		if (edge.when.startsWith("signal:")) {
			const signal = db
				.query<{ evidence: string }, [string, string]>(
					"SELECT evidence FROM signals WHERE objective=? AND name=?",
				)
				.get(edge.id, edge.when.slice(7));
			if (signal) proofs.push({ ...edge, proof: signal.evidence });
			else blocked.push(stopped ?? `${edge.id}: waiting for ${edge.when}`);
			continue;
		}
		const result = db
			.query<
				{
					url: string | null;
					head: string;
					workspace: string;
					status: string;
					number: number;
				},
				[string]
			>(`SELECT o.workspace,o.status,r.number,json_extract(r.data,'$.url') AS url,json_extract(r.data,'$.head') AS head
      FROM objectives o JOIN results r ON r.objective=o.id WHERE o.id=? ORDER BY r.number DESC LIMIT 1`)
			.get(edge.id);
		if (!result || (result.status !== "ready" && result.status !== "done")) {
			blocked.push(stopped ?? `${edge.id}: no passing result`);
			continue;
		}
		if (reviewBlocked?.(edge.id, result.number)) {
			blocked.push(`${edge.id}: waiting for independent review`);
			continue;
		}
		if (edge.when === "done" && result.status !== "done") {
			blocked.push(`${edge.id}: waiting for review acceptance`);
			continue;
		}
		if (edge.when === "merged") {
			const pr = result.url
				? pullRequests.read(result.number, result.url)
				: null;
			if (pr?.state !== "merged") {
				blocked.push(
					`${edge.id}: ${pr ? "waiting for GitHub merge" : "no PR on latest review"}`,
				);
				continue;
			}
			proofs.push({
				...edge,
				proof: `Result ${result.number} merged · ${pr.url}`,
			});
			continue;
		}
		const current = Bun.spawnSync([
			"git",
			"-C",
			result.workspace,
			"rev-parse",
			"HEAD",
		]);
		if (
			current.exitCode !== 0 ||
			current.stdout.toString().trim() !== result.head
		) {
			blocked.push(
				`${edge.id}: checkout missing or changed since verification`,
			);
			continue;
		}
		if (
			edge.when === "integrated" &&
			Bun.spawnSync([
				"git",
				"-C",
				root,
				"merge-base",
				"--is-ancestor",
				result.head,
				candidate,
			]).exitCode !== 0
		) {
			blocked.push(
				`${edge.id}: verified commit is not in the starting history`,
			);
			continue;
		}
		proofs.push({
			...edge,
			proof: `Result ${result.number} at ${result.head}`,
		});
	}
	return { blocked, proofs };
}
