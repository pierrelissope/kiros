import type { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { required } from "./project";

type RequestContent = {
	text: string;
	attachments: string[];
	requirements: string[];
	decisions: string[];
	fileIds?: string[];
};

type Disposition =
	| { kind: "available"; demonstration: string }
	| { kind: "existing"; objective: string }
	| { kind: "reproduced"; scenario: string; regressionCheck: string }
	| { kind: "unreproduced"; report: string }
	| { kind: "decision"; question: string; options: string[] }
	| { kind: "prototype"; question: string }
	| { kind: "objective"; acceptance: string }
	| { kind: "initiative"; proposal: string };

type Route = {
	rationale: string;
	evidence: string[];
	requirements?: string[];
	decisions?: string[];
} & Disposition;
type IntakeRow = {
	id: string;
	content: string;
	revision: number;
	route: string | null;
	objective: string | null;
};

function strings(value: unknown, label: string, minimum = 0): string[] {
	if (
		!Array.isArray(value) ||
		value.length < minimum ||
		!value.every((item) => typeof item === "string" && item.trim())
	)
		throw Error(`Provide ${label} as a list of non-empty strings.`);
	return value;
}

function object(value: unknown): Record<string, unknown> {
	if (!value || typeof value !== "object" || Array.isArray(value))
		throw Error("Provide a proposed route.");
	return value as Record<string, unknown>;
}

function disposition(p: Record<string, unknown>): Disposition {
	switch (p.kind) {
		case "available":
			return {
				kind: p.kind,
				demonstration: required(p.demonstration, "demonstration"),
			};
		case "existing":
			return {
				kind: p.kind,
				objective: required(p.objective, "existing objective"),
			};
		case "reproduced":
			return {
				kind: p.kind,
				scenario: required(p.scenario, "failing scenario"),
				regressionCheck: required(p.regressionCheck, "regression check"),
			};
		case "unreproduced":
			return {
				kind: p.kind,
				report: required(p.report, "reproduction report"),
			};
		case "decision":
			return {
				kind: p.kind,
				question: required(p.question, "question"),
				options: strings(p.options, "options", 2),
			};
		case "prototype":
			return {
				kind: p.kind,
				question: required(p.question, "prototype question"),
			};
		case "objective":
			return {
				kind: p.kind,
				acceptance: required(p.acceptance, "acceptance criteria"),
			};
		case "initiative":
			return {
				kind: p.kind,
				proposal: required(p.proposal, "initiative proposal"),
			};
		default:
			throw Error("Unknown request route.");
	}
}

function view(row: IntakeRow) {
	return {
		id: row.id,
		...(JSON.parse(row.content) as RequestContent),
		revision: row.revision,
		route: row.route === null ? null : (JSON.parse(row.route) as Route),
		objective: row.objective,
	};
}

export class Intake {
	constructor(private db: Database) {
		db.exec(`CREATE TABLE IF NOT EXISTS intake_requests(
			id TEXT PRIMARY KEY, content TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0,
			route TEXT, objective TEXT REFERENCES objectives(id)
		);`);
	}

	private row(id: string) {
		const row = this.db
			.query<IntakeRow, [string]>("SELECT * FROM intake_requests WHERE id=?")
			.get(id);
		if (!row) throw Error("Unknown request.");
		return row;
	}

	summaries() {
		return this.db
			.query<
				{
					id: string;
					text: string;
					objective: string | null;
					kind: Route["kind"] | null;
					related: string | null;
					triage: string | null;
				},
				[]
			>(`SELECT r.id, json_extract(r.content,'$.text') AS text, r.objective,
			json_extract(r.route,'$.kind') AS kind, json_extract(r.route,'$.objective') AS related,
			w.objective AS triage FROM intake_requests r LEFT JOIN workflow_sessions w
			ON w.role='triage' AND w.subject=r.id AND w.revision=0 ORDER BY r.rowid DESC`)
			.all()
			.map(({ kind, related, triage, ...request }) => ({
				...request,
				route: kind ? { kind, ...(related && { objective: related }) } : null,
				triage: triage ? { objective: triage } : null,
			}));
	}

	list() {
		return this.db
			.query<IntakeRow, []>("SELECT * FROM intake_requests ORDER BY rowid DESC")
			.all()
			.map(view);
	}

	get(p: Record<string, unknown>) {
		return view(this.row(required(p.id, "request id")));
	}

	submit(p: Record<string, unknown>) {
		const id = required(p.id, "request id");
		required(p.text, "request text");
		const content = JSON.stringify({
			text: p.text as string,
			attachments: strings(p.attachments ?? [], "attachments"),
			requirements: strings(p.requirements ?? [], "requirements"),
			decisions: strings(p.decisions ?? [], "prior decisions"),
			...(p.fileIds !== undefined && {
				fileIds: strings(p.fileIds, "attachment IDs"),
			}),
		} satisfies RequestContent);
		return this.db
			.transaction(() => {
				this.db
					.query(
						"INSERT INTO intake_requests(id,content) VALUES(?,?) ON CONFLICT(id) DO NOTHING",
					)
					.run(id, content);
				const row = this.row(id);
				if (row.content !== content)
					throw Error("Request id already belongs to a different submission.");
				return view(row);
			})
			.immediate();
	}

	route(p: Record<string, unknown>, checkObjective: (id: string) => unknown) {
		const id = required(p.id, "request id");
		const input = object(p.route);
		const route: Route = {
			...disposition(input),
			rationale: required(input.rationale, "routing rationale"),
			evidence: strings(input.evidence, "investigation evidence", 1),
			...(input.requirements !== undefined && {
				requirements: strings(input.requirements, "extracted requirements"),
			}),
			...(input.decisions !== undefined && {
				decisions: strings(input.decisions, "extracted prior decisions"),
			}),
		};
		const encoded = JSON.stringify(route);
		return this.db
			.transaction(() => {
				const row = this.row(id);
				if (row.route === encoded) return view(row);
				if (row.revision !== p.revision)
					throw Error("Request route changed. Read the current revision.");
				if (
					row.objective ||
					this.db.query("SELECT 1 FROM initiatives WHERE request=?").get(id)
				)
					throw Error(
						"The request already has admitted work or an initiative proposal.",
					);
				if (route.kind === "existing") checkObjective(route.objective);
				this.db
					.query(
						"UPDATE intake_requests SET route=?,revision=revision+1 WHERE id=?",
					)
					.run(encoded, id);
				return view(this.row(id));
			})
			.immediate();
	}

	admit(
		p: Record<string, unknown>,
		addObjective: (params: { id: string; intent: string }) => unknown,
	) {
		const id = required(p.id, "request id");
		return this.db
			.transaction(() => {
				const row = this.row(id);
				const request = view(row);
				if (row.revision !== p.revision)
					throw Error("Request route changed. Read the current revision.");
				if (row.objective) return request;
				const route = request.route;
				if (route?.kind !== "objective" && route?.kind !== "reproduced")
					throw Error("Choose a single-objective route before admission.");
				const objective = `request-${createHash("sha256").update(id).digest("hex")}`;
				const details =
					route.kind === "reproduced"
						? [
								`Reproduction: ${route.scenario}`,
								`Regression check: ${route.regressionCheck}`,
							]
						: [`Acceptance criteria: ${route.acceptance}`];
				const intent = [
					request.text,
					...request.attachments.map((entry) => `Attachment: ${entry}`),
					...new Set(
						[...request.requirements, ...(route.requirements ?? [])].map(
							(entry) => `Requirement: ${entry}`,
						),
					),
					...new Set(
						[...request.decisions, ...(route.decisions ?? [])].map(
							(entry) => `Prior decision: ${entry}`,
						),
					),
					...details,
					...route.evidence.map((entry) => `Triage evidence: ${entry}`),
				].join("\n");
				addObjective({ id: objective, intent });
				this.db
					.query("UPDATE intake_requests SET objective=? WHERE id=?")
					.run(objective, id);
				return view(this.row(id));
			})
			.immediate();
	}
}
