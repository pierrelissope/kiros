import type { Database } from "bun:sqlite";
import { requestFollowUp } from "./follow-up";
import type { AcceptanceScenario, Initiatives } from "./initiative";
import { decisions } from "./plan";
import { git, required, settings } from "./project";
import { verifyCommit } from "./workspace";

type Proof = { key: string; objective: string; review: number; head: string };
type ScenarioEvidence = AcceptanceScenario & {
	passed: boolean;
	observed: string;
	blockedBy?: string;
};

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
		);
		CREATE TABLE IF NOT EXISTS initiative_qa_acceptance(
			attempt INTEGER PRIMARY KEY REFERENCES initiative_qa(number), evidence TEXT NOT NULL
		);
		CREATE TABLE IF NOT EXISTS initiative_qa_authorizations(
			initiative TEXT NOT NULL, revision INTEGER NOT NULL, commands TEXT NOT NULL,
			PRIMARY KEY(initiative,revision),
			FOREIGN KEY(initiative,revision) REFERENCES initiative_revisions(initiative,revision)
		);`);
	}

	private targetCommit(target: string) {
		return git(
			this.root,
			"rev-parse",
			"--verify",
			`refs/heads/${target}^{commit}`,
		).trim();
	}

	private active(id: string) {
		const initiative = this.initiatives.get(id);
		const [revision] = initiative.revisions;
		if (!revision?.approval)
			throw Error("Approve the latest initiative revision before final QA.");
		const target = revision.graph.target;
		const commit = this.targetCommit(target);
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
		const plan = this.preview(id);
		if (plan.missing.length) throw Error(plan.missing.join(" "));
		if (!plan.authorized)
			throw Error(
				"Approve the exact target QA commands for this revision before running them.",
			);
		return {
			revision: revision.revision,
			target,
			commit,
			proofs,
			scenarios: plan.scenarios,
			checks: plan.commands,
			projectChecks: plan.projectChecks,
		};
	}

	preview(id: string) {
		const initiative = this.initiatives.get(id);
		const [revision] = initiative.revisions;
		if (!revision) throw Error("No initiative proposal.");
		const original = this.db
			.query<{ content: string }, [string]>(
				"SELECT content FROM intake_requests WHERE id=?",
			)
			.get(initiative.request);
		const requirements = original
			? (JSON.parse(original.content).requirements as string[])
			: [];
		const missing: string[] = [];
		const memberScenarios: AcceptanceScenario[] =
			revision.graph.members.flatMap((member) => {
				if (!member.check) {
					missing.push(
						`${member.key}: add a target check for its approved acceptance criterion.`,
					);
					return [];
				}
				return [
					{
						member: member.key,
						criterion: member.acceptance,
						expected: member.acceptance,
						command: member.check,
					},
				];
			});
		const combined = revision.graph.scenarios ?? [];
		if (!combined.length)
			missing.push("Add a combined target acceptance scenario.");
		for (const criterion of requirements)
			if (!combined.some((scenario) => scenario.criterion === criterion))
				missing.push(`Missing target evidence for: ${criterion}`);
		const scenarios = [...memberScenarios, ...combined];
		const project = settings(this.root);
		const projectChecks = project.configured ? project.practices.checks : [];
		const commands = [
			...new Set([
				...projectChecks,
				...scenarios.map(({ command }) => command),
			]),
		];
		const approval = this.db
			.query<{ commands: string }, [string, number]>(
				"SELECT commands FROM initiative_qa_authorizations WHERE initiative=? AND revision=?",
			)
			.get(id, revision.revision);
		return {
			revision: revision.revision,
			scenarios,
			projectChecks,
			commands,
			missing,
			authorized: approval?.commands === JSON.stringify(commands),
		};
	}

	authorize(p: Record<string, unknown>) {
		const id = required(p.id, "initiative id");
		return this.db
			.transaction(() => {
				const [revision] = this.initiatives.get(id).revisions;
				if (!revision?.approval || revision.revision !== p.revision)
					throw Error(
						"Approve this exact graph revision before authorizing target QA.",
					);
				const plan = this.preview(id);
				if (plan.missing.length) throw Error(plan.missing.join(" "));
				if (JSON.stringify(p.commands) !== JSON.stringify(plan.commands))
					throw Error(
						"The target QA commands changed. Read the current commands before approving.",
					);
				this.db
					.query(`INSERT INTO initiative_qa_authorizations VALUES(?,?,?)
				ON CONFLICT(initiative,revision) DO UPDATE SET commands=excluded.commands`)
					.run(id, revision.revision, JSON.stringify(plan.commands));
				return this.preview(id);
			})
			.immediate();
	}

	currentOutcomes() {
		// Check only the latest attempt on the current revision. Never replay a plan's QA history for the queue.
		const candidates = this.db
			.query<{ initiative: string; target: string; commitHash: string }, []>(`
			SELECT q.initiative, q.target, q.commitHash FROM initiative_qa q
			WHERE q.number IN (SELECT max(number) FROM initiative_qa GROUP BY initiative)
			AND q.revision=(SELECT max(revision) FROM initiative_revisions WHERE initiative=q.initiative)`)
			.all();
		const result = new Map<string, "verified" | "failed">();
		const heads = new Map<string, string | null>();
		for (const { initiative, target, commitHash } of candidates) {
			if (!heads.has(target)) {
				try {
					heads.set(target, this.targetCommit(target));
				} catch {
					heads.set(target, null);
				}
			}
			if (heads.get(target) !== commitHash) continue;
			const outcome = this.status(initiative, "latest");
			if (outcome.closed) result.set(initiative, "verified");
			else if ("failed" in outcome && outcome.failed)
				result.set(initiative, "failed");
		}
		return result;
	}

	status(id: string, scope: "history" | "latest" = "history") {
		if (scope === "history") this.initiatives.get(id);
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
					acceptance: string | null;
				},
				[string, number]
			>(
				`SELECT q.number,q.revision,q.target,q.commitHash,q.proofs,q.checks,q.passed,a.evidence AS acceptance
					FROM initiative_qa q LEFT JOIN initiative_qa_acceptance a ON a.attempt=q.number
					WHERE q.initiative=? ORDER BY q.number DESC LIMIT ?`,
			)
			.all(id, scope === "latest" ? 1 : -1)
			.map((row) => ({
				...row,
				proofs: JSON.parse(row.proofs) as Proof[],
				checks: JSON.parse(row.checks) as ReturnType<typeof verifyCommit>,
				passed: !!row.passed,
				acceptance: row.acceptance
					? (JSON.parse(row.acceptance) as ScenarioEvidence[])
					: [],
			}));
		const latest = history[0];
		if (!latest) return { closed: false, history };
		try {
			const active = this.active(id);
			const current =
				latest.revision === active.revision &&
				latest.commitHash === active.commit &&
				JSON.stringify(latest.proofs) === JSON.stringify(active.proofs) &&
				JSON.stringify(latest.checks.map(({ command }) => command)) ===
					JSON.stringify(active.checks);
			const closed =
				current &&
				latest.passed &&
				latest.acceptance.length === active.scenarios.length;
			const failed =
				current && latest.checks.find((check) => check.prerequisiteFailed);
			return {
				closed,
				...(scope === "latest" && { failed: current && !latest.passed }),
				history,
				...(failed && {
					reason: `Target QA blocked by ${failed.command}. ${failed.output.trim()}`,
				}),
			};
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
		if (p.automatic === true) {
			const state = this.status(id);
			const last = state.history[0];
			if (
				last?.revision === admission.revision &&
				last.commitHash === admission.commit &&
				JSON.stringify(last.proofs) === JSON.stringify(admission.proofs) &&
				JSON.stringify(last.checks.map(({ command }) => command)) ===
					JSON.stringify(admission.checks)
			)
				return state;
		}
		const scenarioCommands = new Set(
			admission.scenarios.map(({ command }) => command),
		);
		const prerequisites = new Set(
			admission.projectChecks.filter(
				(command) => !scenarioCommands.has(command),
			),
		);
		const results = verifyCommit(
			this.root,
			admission.commit,
			admission.checks,
			{ prerequisites },
		);
		const evidence: ScenarioEvidence[] = admission.scenarios.map((scenario) => {
			const result = results.find(
				(check) => check.command === scenario.command,
			);
			return {
				...scenario,
				passed: result?.passed === true,
				...(result?.blockedBy && { blockedBy: result.blockedBy }),
				observed:
					result?.output.trim() ||
					(result?.passed
						? "Command exited successfully."
						: "Command failed without output."),
			};
		});
		return this.db
			.transaction(() => {
				let unchanged = false;
				try {
					unchanged =
						JSON.stringify(this.active(id)) === JSON.stringify(admission);
				} catch {}
				const passed = unchanged && results.every((check) => check.passed);
				const saved = this.db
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
				this.db
					.query("INSERT INTO initiative_qa_acceptance VALUES(?,?)")
					.run(saved.lastInsertRowid, JSON.stringify(evidence));
				return this.status(id);
			})
			.immediate();
	}

	correct(
		p: Record<string, unknown>,
		beforeFollowUp: (review: number) => void,
	) {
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
				if (
					failed.checks.some((check) => check.prerequisiteFailed) &&
					!failed.acceptance.some(
						(scenario) => !scenario.passed && !scenario.blockedBy,
					)
				)
					throw Error(
						"Resolve the configured project check failure and rerun target QA before requesting a product correction.",
					);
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
				beforeFollowUp(member.review);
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
