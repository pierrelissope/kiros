import type { Database } from "bun:sqlite";
import { type Kind, requestedKinds, requireKinds } from "./deliverables";
import { required } from "./project";

type Step = {
	id: string;
	title: string;
	after: string[];
	started: boolean;
	evidence: string | null;
};
type Plan = {
	revision: number;
	playbook: string;
	title?: string;
	deliverables?: Kind[];
	requestedDeliverables?: Kind[];
	steps: Step[];
};
type Decision = { ref: string; blocks: string[] };
type State = "done" | "blocked" | "waiting" | "running" | "ready";
type VisibleStep = Step & {
	state: State;
	decisions: string[];
	waitingFor: string[];
};

export function readPlan(db: Database, id: string): Plan | null {
	const row = db
		.query<{ data: string }, [string]>(
			"SELECT data FROM plans WHERE objective=?",
		)
		.get(id);
	return row ? JSON.parse(row.data) : null;
}
function save(db: Database, id: string, plan: Plan) {
	db.query(
		"INSERT INTO plans VALUES(?,?) ON CONFLICT(objective) DO UPDATE SET data=excluded.data",
	).run(id, JSON.stringify(plan));
}
export function stepIds(value: unknown, label: string): string[] {
	if (
		!Array.isArray(value) ||
		!value.every(
			(id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(id),
		)
	)
		throw Error(`Invalid step IDs in ${label}.`);
	return [...new Set<string>(value)].sort();
}
export function decisions(db: Database, id: string): Decision[] {
	return db
		.query<{ ref: string; blocks: string }, [string]>(
			"SELECT ref,blocks FROM inbox WHERE objective=? AND kind='decision' AND answer IS NULL ORDER BY rowid",
		)
		.all(id)
		.map((row) => ({ ...row, blocks: JSON.parse(row.blocks) }));
}

function visibleSteps(steps: Step[], open: Decision[]) {
	const byId = new Map(steps.map((s) => [s.id, s]));
	const result = new Map<string, VisibleStep>();
	const visiting = new Set<string>();
	function visit(id: string): VisibleStep {
		const seen = result.get(id);
		if (seen) return seen;
		const step = byId.get(id);
		if (!step) throw Error(`Unknown prerequisite step: ${id}`);
		if (visiting.has(id)) throw Error("Step dependency cycle.");
		visiting.add(id);
		const parents = step.after.map(visit).filter((p) => p.state !== "done");
		const refs = new Set(
			open
				.filter((d) => !d.blocks.length || d.blocks.includes(id))
				.map((d) => d.ref),
		);
		for (const p of parents) for (const ref of p.decisions) refs.add(ref);
		const state: State = step.evidence
			? "done"
			: refs.size
				? "blocked"
				: parents.length
					? "waiting"
					: step.started
						? "running"
						: "ready";
		const entry = {
			...step,
			state,
			decisions: step.evidence ? [] : [...refs],
			waitingFor: parents.map((p) => p.id),
		};
		result.set(id, entry);
		visiting.delete(id);
		return entry;
	}
	return steps.map((s) => visit(s.id));
}
export function planView(db: Database, id: string, open: Decision[]) {
	const plan = readPlan(db, id);
	if (!plan) return null;
	const steps = visibleSteps(plan.steps, open);
	return {
		...plan,
		steps,
		done: steps.filter((s) => s.state === "done").length,
	};
}
export type PlanView = NonNullable<ReturnType<typeof planView>>;

export function revisePlan(
	db: Database,
	id: string,
	p: Record<string, unknown>,
	sealed: boolean,
	requested: Kind[],
) {
	const old = readPlan(db, id);
	const playbook = required(p.playbook ?? old?.playbook, "playbook");
	const title =
		p.title === undefined ? old?.title : required(p.title, "objective title");
	if (title && /[\r\n\u2028\u2029]/u.test(title))
		throw Error("Use one line for the objective title.");
	// The owner can identify explicit requests in the user's prose during framing.
	const previousRequests = old?.requestedDeliverables ?? requested;
	const requestedDeliverables =
		p.requestedDeliverables === undefined
			? previousRequests
			: requestedKinds(p.requestedDeliverables);
	requireKinds(previousRequests, requestedDeliverables);
	const deliverables =
		p.deliverables === undefined
			? old?.deliverables
			: requestedKinds(p.deliverables);
	if (deliverables) requireKinds(requestedDeliverables, deliverables);
	let steps = old?.steps ?? [];
	if (p.steps !== undefined) {
		if (!Array.isArray(p.steps)) throw Error("Expected an array of steps.");
		const seen = new Set<string>();
		steps = p.steps.map((input) => {
			const [key] = stepIds([input?.id], "plan");
			if (seen.has(key)) throw Error(`Duplicate step: ${key}`);
			seen.add(key);
			const previous = old?.steps.find((s) => s.id === key);
			const title = required(input.title, "step title"),
				after = stepIds(input.after ?? [], "after");
			if (
				previous?.started &&
				(JSON.stringify(previous.after) !== JSON.stringify(after) ||
					(previous.evidence && previous.title !== title))
			)
				throw Error(
					"Keep the prerequisites of started steps and the title of completed steps.",
				);
			return {
				id: key,
				title,
				after,
				started: previous?.started ?? false,
				evidence: previous?.evidence ?? null,
			};
		});
		const referenced = db
			.query<{ step: string }, [string]>(
				"SELECT DISTINCT j.value AS step FROM inbox i,json_each(i.blocks) j WHERE i.objective=?",
			)
			.all(id);
		if (
			old?.steps.some((s) => s.started && !seen.has(s.id)) ||
			referenced.some((s) => !seen.has(s.step))
		)
			throw Error("Keep started steps and steps referenced by decisions.");
		visibleSteps(steps, []);
	}
	if (!old?.title && title && !steps.length)
		throw Error("Publish the objective title with the first steps.");
	if (
		old?.playbook === playbook &&
		old.title === title &&
		JSON.stringify(old.deliverables) === JSON.stringify(deliverables) &&
		JSON.stringify(previousRequests) ===
			JSON.stringify(requestedDeliverables) &&
		JSON.stringify(old.steps) === JSON.stringify(steps)
	)
		return;
	if (sealed) throw Error("Objective already delivered.");
	if ((p.revision ?? 0) !== (old?.revision ?? 0))
		throw Error("Plan changed. Read the current revision.");
	save(db, id, {
		revision: (old?.revision ?? 0) + 1,
		playbook,
		title,
		steps,
		deliverables,
		requestedDeliverables,
	});
}

export function updateStep(
	db: Database,
	id: string,
	key: unknown,
	evidence: string | null,
) {
	const plan = readPlan(db, id);
	const step = plan?.steps.find((s) => s.id === key);
	if (!step || !plan) throw Error("Unknown step.");
	if (step.evidence) {
		if (evidence && step.evidence !== evidence)
			throw Error("Step already completed with different evidence.");
		return;
	}
	const visible = visibleSteps(plan.steps, decisions(db, id)).find(
		(s) => s.id === key,
	);
	if (visible?.state !== "ready" && visible?.state !== "running")
		throw Error(
			`Step ${key} is ${visible?.state}: ${[...(visible?.decisions ?? []), ...(visible?.waitingFor ?? [])].join(", ")}`,
		);
	if (evidence && !step.started)
		throw Error("Start this step before recording evidence.");
	step.started = true;
	step.evidence = evidence;
	save(db, id, plan);
}
