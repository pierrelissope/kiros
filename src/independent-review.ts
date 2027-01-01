import type { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { requestFollowUp, reviewNumber } from "./follow-up";
import { required } from "./project";
import { checkReviewTemplate, type Review } from "./review";

const defaults = { initiatives: true, riskAtOrAbove: null as number | null };
type Round = {
	result: number;
	reviewer: string;
	digest: string;
	verdict: "pass" | "changes" | null;
	evidence: string | null;
	findings: string | null;
	response: string | null;
	arbitration: string | null;
};

function digest(content: object) {
	return createHash("sha256").update(JSON.stringify(content)).digest("hex");
}

export class IndependentReviews {
	constructor(
		private db: Database,
		private reviewSlots: () => number,
	) {
		db.exec(`CREATE TABLE IF NOT EXISTS independent_review_policy(
			id INTEGER PRIMARY KEY CHECK(id=1), initiatives INTEGER NOT NULL, risk INTEGER
		);
		CREATE TABLE IF NOT EXISTS independent_review_authors(
			result INTEGER PRIMARY KEY REFERENCES results(number), terminal TEXT NOT NULL
		);
		CREATE TABLE IF NOT EXISTS independent_reviews(
			result INTEGER PRIMARY KEY REFERENCES results(number), reviewer TEXT NOT NULL, digest TEXT NOT NULL,
			verdict TEXT, evidence TEXT, findings TEXT, response TEXT, arbitration TEXT
		);
		CREATE TABLE IF NOT EXISTS independent_reviewer_changes(
			number INTEGER PRIMARY KEY, result INTEGER NOT NULL REFERENCES results(number),
			previous TEXT NOT NULL, reviewer TEXT NOT NULL, evidence TEXT NOT NULL
		);
		CREATE TRIGGER IF NOT EXISTS initiative_review_verdict AFTER UPDATE OF verdict ON independent_reviews
		WHEN new.verdict IS NOT old.verdict BEGIN
			INSERT INTO initiative_events(initiative,kind,objective,detail)
			SELECT a.initiative,'independent_review',a.objective,new.verdict
			FROM initiative_assignments a JOIN results r ON r.objective=a.objective AND r.number=new.result
			WHERE a.revision=(
				SELECT max(revision) FROM initiative_revisions WHERE initiative=a.initiative AND approval IS NOT NULL
			);
		END;`);
	}

	policy() {
		const saved = this.db
			.query<{ initiatives: number; risk: number | null }, []>(
				"SELECT initiatives,risk FROM independent_review_policy WHERE id=1",
			)
			.get();
		return saved
			? { initiatives: !!saved.initiatives, riskAtOrAbove: saved.risk }
			: defaults;
	}

	configure(p: Record<string, unknown>) {
		const { initiatives, riskAtOrAbove } = p;
		if (
			typeof initiatives !== "boolean" ||
			(riskAtOrAbove !== null &&
				![1, 2, 3, 4, 5].includes(riskAtOrAbove as number))
		)
			throw Error(
				"Choose whether initiatives require review and a risk level or null.",
			);
		return this.db
			.transaction(() => {
				const current = this.policy();
				const previous = p.previous as Partial<typeof defaults> | undefined;
				if (
					previous?.initiatives !== current.initiatives ||
					previous.riskAtOrAbove !== current.riskAtOrAbove
				)
					throw Error("Review policy changed. Read the current policy.");
				this.db
					.query(
						"INSERT INTO independent_review_policy VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET initiatives=excluded.initiatives,risk=excluded.risk",
					)
					.run(+initiatives, riskAtOrAbove as number | null);
				return this.policy();
			})
			.immediate();
	}

	needsReview(id: string, risk: (() => number | null) | undefined) {
		const policy = this.policy();
		return (
			(policy.initiatives &&
				!!this.db
					.query(
						"SELECT 1 FROM initiative_assignments WHERE objective=? LIMIT 1",
					)
					.get(id)) ||
			(risk !== undefined &&
				policy.riskAtOrAbove !== null &&
				(risk() ?? 5) >= policy.riskAtOrAbove)
		);
	}

	recordAuthor(number: number, terminal: string | undefined) {
		if (terminal && /^t[a-z0-9]+$/i.test(terminal))
			this.db
				.query("INSERT INTO independent_review_authors VALUES(?,?)")
				.run(number, terminal);
	}

	private result(id: string, number: unknown) {
		const latest = this.db
			.query<{ number: number; data: string; status: string }, [string]>(
				"SELECT r.number,r.data,o.status FROM results r JOIN objectives o ON o.id=r.objective WHERE r.objective=? ORDER BY r.number DESC LIMIT 1",
			)
			.get(id);
		if (!latest || latest.number !== reviewNumber(number))
			throw Error("Review the latest saved result.");
		const { url: _url, ...content } = JSON.parse(latest.data);
		return {
			number: latest.number,
			status: latest.status,
			content,
			digest: digest(content),
		};
	}

	private round(number: number) {
		return this.db
			.query<Round, [number]>(
				"SELECT * FROM independent_reviews WHERE result=?",
			)
			.get(number);
	}

	list(id: string) {
		return this.db
			.query<Round, [string]>(
				"SELECT i.* FROM independent_reviews i JOIN results r ON r.number=i.result WHERE r.objective=? ORDER BY i.result DESC",
			)
			.all(id)
			.map((round) => ({
				...round,
				findings: round.findings === null ? [] : JSON.parse(round.findings),
			}));
	}

	current(number: number, result: Omit<Review, "number" | "stale">) {
		const round = this.round(number);
		if (!round) return null;
		const { url: _url, ...content } = result;
		if (round.digest !== digest(content)) return null;
		const findings: { text: string }[] = JSON.parse(round.findings ?? "[]");
		return {
			reviewer: round.reviewer,
			verdict: round.verdict,
			findings: findings.map((item) => item.text),
		};
	}

	checkout(id: string, number: unknown, terminal: string | undefined) {
		const result = this.result(id, number);
		const round = this.round(result.number);
		if (!terminal || terminal !== round?.reviewer)
			throw Error("Open the verification checkout from the assigned terminal.");
		return {
			number: result.number,
			head: result.content.head as string,
			digest: result.digest,
		};
	}

	checkEscalation(id: string) {
		const history = this.list(id).slice(0, 3);
		if (
			history.length === 3 &&
			history.every(({ verdict }) => verdict === "changes") &&
			!history[0].arbitration
		)
			throw Error(
				"Three rounds requested changes. Record the operator's next action before assigning another reviewer.",
			);
	}

	assign(id: string, p: Record<string, unknown>, author: string | undefined) {
		const reviewer = required(p.reviewer, "reviewer Herdr terminal");
		if (!/^t[a-z0-9]+$/i.test(reviewer))
			throw Error("Use a reviewer Herdr terminal address.");
		return this.db
			.transaction(() => {
				const result = this.result(id, p.result);
				if (result.status !== "ready")
					throw Error(
						"Save a passing result before assigning independent review.",
					);
				const authorTerminal = this.db
					.query("SELECT 1 FROM owners WHERE objective=? AND address=?")
					.get(id, reviewer);
				const savedAuthor = this.db
					.query(
						"SELECT 1 FROM independent_review_authors WHERE result=? AND terminal=?",
					)
					.get(result.number, reviewer);
				if (reviewer === author || authorTerminal || savedAuthor)
					throw Error(
						"Assign a reviewer terminal distinct from every recorded author terminal.",
					);
				const existing = this.round(result.number);
				if (existing) {
					if (p.previous !== undefined) {
						if (
							existing.verdict ||
							existing.reviewer !== p.previous ||
							existing.reviewer === reviewer
						)
							throw Error(
								"Read the assigned reviewer before replacing a pending assignment.",
							);
						const evidence = required(
							p.evidence,
							"reason for replacing the reviewer",
						);
						this.db
							.query(
								"INSERT INTO independent_reviewer_changes(result,previous,reviewer,evidence) VALUES(?,?,?,?)",
							)
							.run(result.number, existing.reviewer, reviewer, evidence);
						this.db
							.query("UPDATE independent_reviews SET reviewer=? WHERE result=?")
							.run(reviewer, result.number);
						return this.round(result.number);
					}
					if (existing.reviewer !== reviewer)
						throw Error("This result already has an assigned reviewer.");
					return existing;
				}
				this.checkEscalation(id);
				const active =
					this.db
						.query<{ count: number }, []>(`SELECT count(*) AS count
				FROM independent_reviews i JOIN results r ON r.number=i.result JOIN objectives o ON o.id=r.objective
				WHERE i.verdict IS NULL AND o.status='ready'
				AND r.number=(SELECT max(number) FROM results WHERE objective=r.objective)`)
						.get()?.count ?? 0;
				if (active >= this.reviewSlots())
					throw Error("Independent review capacity is full.");
				this.db
					.query(
						"INSERT INTO independent_reviews(result,reviewer,digest) VALUES(?,?,?)",
					)
					.run(result.number, reviewer, result.digest);
				return this.round(result.number);
			})
			.immediate();
	}

	submit(id: string, p: Record<string, unknown>, terminal: string | undefined) {
		const verdict = p.verdict;
		if (verdict !== "pass" && verdict !== "changes")
			throw Error("Choose pass or changes.");
		const evidence = required(p.evidence, "independent verification evidence");
		const raw = p.findings ?? [];
		if (!Array.isArray(raw)) throw Error("Provide findings as a list.");
		const findings = raw.map((entry) => {
			if (!["blocking", "advisory"].includes(entry?.severity))
				throw Error("Choose blocking or advisory severity.");
			return {
				severity: entry.severity as string,
				text: required(entry.text, "finding"),
				evidence: required(entry.evidence, "finding evidence"),
			};
		});
		if (
			findings.some((finding) => finding.severity === "blocking") !==
			(verdict === "changes")
		)
			throw Error(
				"A changes verdict requires a blocking finding. A passing verdict cannot contain one.",
			);
		return this.db
			.transaction(() => {
				const result = this.result(id, p.result);
				const round = this.round(result.number);
				if (
					!terminal ||
					round?.reviewer !== terminal ||
					round.digest !== result.digest ||
					p.digest !== result.digest
				)
					throw Error(
						"Only the assigned reviewer terminal can submit a verdict for this content.",
					);
				if (round.verdict) {
					if (
						round.verdict !== verdict ||
						round.evidence !== evidence ||
						round.findings !== JSON.stringify(findings)
					)
						throw Error("A submitted verdict is immutable.");
					return round;
				}
				if (result.status !== "ready")
					throw Error("A newer correction is in progress.");
				if (
					verdict === "pass" &&
					(result.content.html !== undefined ||
						result.content.deliverables?.some(
							(item: { kind: string }) => item.kind === "pr",
						))
				) {
					if (!result.content.html)
						throw Error("The PR review requires the configured HTML template.");
					checkReviewTemplate(result.content.html);
				}
				this.db
					.query(
						"UPDATE independent_reviews SET verdict=?,evidence=?,findings=? WHERE result=?",
					)
					.run(verdict, evidence, JSON.stringify(findings), result.number);
				return this.round(result.number);
			})
			.immediate();
	}

	respond(id: string, p: Record<string, unknown>) {
		const response = required(p.response, "response to findings");
		return this.db
			.transaction(() => {
				const result = this.result(id, p.result);
				const round = this.round(result.number);
				if (round?.verdict !== "changes")
					throw Error("Respond to a changes verdict.");
				if (round.response && round.response !== response)
					throw Error("The response is already recorded.");
				this.db
					.query("UPDATE independent_reviews SET response=? WHERE result=?")
					.run(response, result.number);
				return this.round(result.number);
			})
			.immediate();
	}

	arbitrate(id: string, p: Record<string, unknown>) {
		const number = reviewNumber(p.result);
		const explanation = required(p.arbitration, "operator arbitration");
		return this.db
			.transaction(() => {
				const round = this.list(id)[0];
				if (round?.result !== number || round.verdict !== "changes")
					throw Error("Arbitrate the latest changes verdict.");
				if (round.arbitration && round.arbitration !== explanation)
					throw Error("This arbitration is already recorded.");
				this.db
					.query("UPDATE independent_reviews SET arbitration=? WHERE result=?")
					.run(explanation, number);
				return this.round(number);
			})
			.immediate();
	}

	correct(id: string, p: Record<string, unknown>) {
		const correction = required(p.correction, "correction scope");
		return this.db
			.transaction(() => {
				const result = this.result(id, p.result);
				const round = this.round(result.number);
				if (round?.verdict !== "changes")
					throw Error("A changes verdict is required.");
				const text = `Correct independent review ${result.number}.\n${correction}`;
				requestFollowUp(this.db, id, result.number, text);
				return this.round(result.number);
			})
			.immediate();
	}
}
