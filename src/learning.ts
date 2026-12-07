import type { Database } from "bun:sqlite";
import { required } from "./project";

type Sample = {
	cause: string;
	playbook: string;
	proposal: string;
	adoptedThrough: number | null;
	fixCommit: string | null;
};
export function observeCause(
	db: Database,
	id: string,
	cause: unknown,
	practice: unknown,
) {
	const code = required(cause, "stable cause");
	if (!/^[a-z0-9][a-z0-9._-]{0,99}$/.test(code))
		throw Error("Use a stable lowercase cause ID.");
	const fix = required(practice, "proposed practice");
	db.query(
		"INSERT OR IGNORE INTO blocker_observations(objective,cause,practice) VALUES(?,?,?)",
	).run(id, code, fix);
}

// Call inside the same transaction as the observation or first playbook selection.
export function suggestPractices(
	db: Database,
	id: string,
	propose: (text: string, evidence: string) => string,
) {
	const groups = db
		.query<
			{ cause: string; playbook: string; practice: string },
			[string]
		>(`SELECT o.cause,r.playbook,o.practice
		FROM blocker_observations o JOIN learning_runs r ON r.objective=o.objective
		WHERE o.objective=? AND r.playbook IS NOT NULL AND NOT EXISTS
		(SELECT 1 FROM measured_practices m WHERE m.cause=o.cause AND m.playbook=r.playbook)`)
		.all(id);
	for (const group of groups) {
		const hits = db
			.query<
				{ objective: string },
				[string, string]
			>(`SELECT o.objective FROM blocker_observations o JOIN learning_runs r ON r.objective=o.objective
			WHERE r.playbook=? AND o.cause=? ORDER BY r.seq`)
			.all(group.playbook, group.cause);
		if (hits.length < 2) continue;
		const ref = propose(
			group.practice,
			`${group.cause} (${group.playbook}): ${hits.map((h) => `kiros show ${h.objective}`).join(", ")}`,
		);
		db.query(
			"INSERT INTO measured_practices(cause,playbook,proposal) VALUES(?,?,?)",
		).run(group.cause, group.playbook, ref);
	}
}
export function recordAdoption(
	db: Database,
	ref: string,
	commit: string | null = null,
) {
	const updated = db
		.query(
			"UPDATE measured_practices SET fixCommit=?,adoptedThrough=(SELECT coalesce(max(seq),0) FROM learning_runs) WHERE proposal=? AND adoptedThrough IS NULL",
		)
		.run(commit, ref);
	if (commit && !updated.changes)
		throw Error("Choose a measured improvement for a code fix.");
}
export function metrics(db: Database, root: string) {
	const groups = db
		.query<Sample & { text: string; answer: string | null }, []>(
			`SELECT m.*,i.text,i.answer FROM measured_practices m JOIN inbox i ON i.ref=m.proposal ORDER BY m.playbook,m.cause`,
		)
		.all();
	return groups.map((g) => {
		const rows = db
			.query<
				{
					id: string;
					base: string;
					affected: number;
					exposed: number;
					seq: number;
				},
				[string, string, string]
			>(`SELECT r.objective AS id,r.seq,o.base,obs.objective IS NOT NULL AS affected,
			EXISTS(SELECT 1 FROM json_each(o.practices,'$.guidance') WHERE value=?) AS exposed
			FROM learning_runs r JOIN objectives o ON o.id=r.objective
			LEFT JOIN blocker_observations obs ON obs.objective=r.objective AND obs.cause=?
			WHERE r.playbook=? ORDER BY r.seq`)
			.all(g.text, g.cause, g.playbook);
		const summarize = (sample: typeof rows) => {
			const affected = sample.filter((r) => r.affected).map((r) => r.id);
			return {
				eligible: sample.length,
				affected,
				rate: sample.length ? affected.length / sample.length : null,
			};
		};
		const before = summarize(
			rows.filter(
				(r) => g.adoptedThrough === null || r.seq <= g.adoptedThrough,
			),
		);
		const exposure = new Map<string, boolean>();
		const after = summarize(
			rows.filter((r) => {
				if (g.adoptedThrough === null || r.seq <= g.adoptedThrough)
					return false;
				if (!g.fixCommit) return Boolean(r.exposed);
				if (!exposure.has(r.base)) {
					const check = Bun.spawnSync([
						"git",
						"-C",
						root,
						"merge-base",
						"--is-ancestor",
						g.fixCommit,
						r.base,
					]);
					if (check.exitCode !== 0 && check.exitCode !== 1)
						throw Error("Cannot verify the fix in a sampled baseline.");
					exposure.set(r.base, check.exitCode === 0);
				}
				return exposure.get(r.base);
			}),
		);
		return {
			cause: g.cause,
			playbook: g.playbook,
			proposal: g.proposal,
			practice: g.text,
			adoption: g.answer,
			fixCommit: g.fixCommit,
			before,
			after,
		};
	});
}
