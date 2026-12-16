import type { Database } from "bun:sqlite";
import { requestFollowUp } from "./follow-up";
import type { Initiatives } from "./initiative";
import { decisions } from "./plan";
import { git, required, settings } from "./project";
import { verifyCommit } from "./workspace";

type Proof = { key: string; objective: string; review: number; head: string };

export class InitiativeQa {
	constructor(
		private db: Database,
		private root: string,
		private initiatives: Initiatives,
		private reviewBlocked: (id: string, review: number) => boolean,
		private dependencyBlocks: (id: string, commit: string) => string[],
	) {
		db.exec(`CREATE TABLE IF NOT EXISTS initiative_qa(
			number INTEGER PRIMARY KEY, initiative TEXT NOT NULL, revision INTEGER NOT NULL,
			target TEXT NOT NULL, commitHash TEXT NOT NULL, proofs TEXT NOT NULL, checks TEXT NOT NULL,
			passed INTEGER NOT NULL,
			FOREIGN KEY(initiative,revision) REFERENCES initiative_revisions(initiative,revision)
		);`);
	}

	private active(id: string) {
		const [revision] = this.initiatives.get(id).revisions;
		if (!revision?.approval)
			throw Error("Approve the latest initiative revision before final QA.");
		const target = revision.graph.target;
		const commit = git(
			this.root,
			"rev-parse",
			"--verify",
			`refs/heads/${target}^{commit}`,
		).trim();
		const proofs = revision.assignments.map(({ key, objective }) => {
			if (decisions(this.db, objective).length)
				throw Error(`${key}: waiting for a human decision.`);
			const blocking = this.dependencyBlocks(objective, commit);
			if (blocking.length) throw Error(`${key}: ${blocking.join("; ")}`);
			const result = this.db
				.query<{ review: number; status: string; head: string }, [string]>(
					`SELECT r.number AS review,o.status,json_extract(r.data,'$.head') AS head
				FROM results r JOIN objectives o ON o.id=r.objective WHERE r.objective=?
				ORDER BY r.number DESC LIMIT 1`,
				)
				.get(objective);
			if (
				!result ||
				!["ready", "done"].includes(result.status) ||
				this.reviewBlocked(objective, result.review)
			)
				throw Error(
					`${key}: waiting for a passing result and any required independent review.`,
				);
			const ancestry = Bun.spawnSync(
				[
					"git",
					"-C",
					this.root,
					"merge-base",
					"--is-ancestor",
					result.head,
					commit,
				],
				{ stdout: "ignore", stderr: "ignore" },
			);
			if (ancestry.exitCode !== 0)
				throw Error(
					`${key}: the reviewed commit is not integrated into ${target}.`,
				);
			return { key, objective, review: result.review, head: result.head };
		});
		return { revision: revision.revision, target, commit, proofs };
	}

	status(id: string) {
		this.initiatives.get(id);
		const history = this.db
			.query<
				{
					number: number;
					revision: number;
					target: string;
					commitHash: string;
					proofs: string;
					checks: string;
					passed: number;
				},
				[string]
			>(
				"SELECT number,revision,target,commitHash,proofs,checks,passed FROM initiative_qa WHERE initiative=? ORDER BY number DESC",
			)
			.all(id)
			.map((row) => ({
				...row,
				proofs: JSON.parse(row.proofs) as Proof[],
				checks: JSON.parse(row.checks) as ReturnType<typeof verifyCommit>,
				passed: !!row.passed,
			}));
		const latest = history[0];
		if (!latest) return { closed: false, history };
		try {
			const active = this.active(id);
			const closed =
				latest.passed &&
				latest.revision === active.revision &&
				latest.commitHash === active.commit &&
				JSON.stringify(latest.proofs) === JSON.stringify(active.proofs) &&
				JSON.stringify(latest.checks.map(({ command }) => command)) ===
					JSON.stringify(settings(this.root).practices.checks);
			return { closed, history };
		} catch (error) {
			return {
				closed: false,
				reason: error instanceof Error ? error.message : String(error),
				history,
			};
		}
	}

	run(p: Record<string, unknown>) {
		const id = required(p.id, "initiative id");
		const admission = this.db.transaction(() => this.active(id)).deferred();
		if (p.revision !== admission.revision)
			throw Error("Read the current approved initiative revision.");
		const checks = settings(this.root).practices.checks;
		if (!checks.length)
			throw Error("Configure final QA checks before running verification.");
		const results = verifyCommit(this.root, admission.commit, checks);
		return this.db
			.transaction(() => {
				const unchanged = (() => {
					try {
						return (
							JSON.stringify(this.active(id)) === JSON.stringify(admission) &&
							JSON.stringify(settings(this.root).practices.checks) ===
								JSON.stringify(checks)
						);
					} catch {
						return false;
					}
				})();
				const passed = unchanged && results.every((check) => check.passed);
				this.db
					.query(
						"INSERT INTO initiative_qa(initiative,revision,target,commitHash,proofs,checks,passed) VALUES(?,?,?,?,?,?,?)",
					)
					.run(
						id,
						admission.revision,
						admission.target,
						admission.commit,
						JSON.stringify(admission.proofs),
						JSON.stringify(results),
						+passed,
					);
				return this.status(id);
			})
			.immediate();
	}

	correct(p: Record<string, unknown>) {
		const id = required(p.id, "initiative id");
		const key = required(p.member, "affected member key");
		const reason = required(p.correction, "target QA failure and correction");
		return this.db
			.transaction(() => {
				const { history } = this.status(id);
				const failed = history[0];
				if (
					!failed ||
					failed.number !== p.attempt ||
					failed.passed ||
					!failed.checks.some((check) => !check.passed)
				)
					throw Error("Choose the latest failed QA attempt.");
				const member = failed.proofs.find((proof) => proof.key === key);
				const [active] = this.initiatives.get(id).revisions;
				if (
					!member ||
					active?.revision !== failed.revision ||
					!active.approval ||
					git(
						this.root,
						"rev-parse",
						"--verify",
						`refs/heads/${failed.target}^{commit}`,
					).trim() !== failed.commitHash
				)
					throw Error(
						"The affected assignment or target changed. Run QA again.",
					);
				return requestFollowUp(
					this.db,
					member.objective,
					member.review,
					`Correct target QA attempt ${failed.number} on ${failed.target} at ${failed.commitHash}.\n${reason}`,
				);
			})
			.immediate();
	}
}
