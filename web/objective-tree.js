import { messageTitle } from "./message-editor.js";
import { objectiveHref } from "./ui.js";

export const requestHref = (id) => `#request/${encodeURIComponent(id)}`;

const outcomes = {
	available: ["done", "Answer available"],
	existing: ["done", "Related work"],
	reproduced: ["queued", "Issue reproduced"],
	unreproduced: ["waiting", "Needs more evidence"],
	decision: ["decision", "Needs your answer"],
	prototype: ["waiting", "Experiment proposed"],
	objective: ["queued", "Waiting to start"],
	initiative: ["waiting", "Waiting for a plan"],
};

function intakeStatus(request, items) {
	if (request.objective) return ["stopped", "Objective unavailable"];
	if (
		request.route?.kind === "decision" &&
		request.triage &&
		!items.some(
			(entry) =>
				entry.kind === "decision" &&
				entry.objective === request.triage.objective,
		)
	)
		return ["waiting", "Answer sent"];
	return (
		outcomes[request.route?.kind] ??
		(request.triage
			? ["running", "Reviewing your objective"]
			: ["queued", "Awaiting triage"])
	);
}

const stages = [
	["decision", "need input"],
	["failed", "failed"],
	["review", "submitted"],
	["running", "running"],
	["waiting", "waiting"],
	["queued", "queued"],
	["stopped", "stopped"],
];

export function qaStatus(progress) {
	const { state, count, automatic, target, inMain } = progress ?? {};
	switch (state) {
		case "running":
			return [
				"running",
				`Final QA running · ${automatic ? "Coordinator" : "Kiros"} checking ${count} ${count === 1 ? "command" : "commands"} · No action needed`,
			];
		case "previous":
			return [
				"waiting",
				"QA running on an earlier version · Wait for it to finish",
			];
		case "queued":
			return ["waiting", "Final QA queued · Coordinator has pending work"];
		case "authorization":
			return ["decision", "Authorize final QA in Plan controls"];
		case "missing":
			return ["decision", "Add missing target checks to the plan"];
		case "failed":
			return [
				"failed",
				"Final verification failed · Inspect the failed checks",
			];
		case "blocked":
			return ["waiting", `Final QA blocked · ${progress.reason}`];
		case "ready":
			return ["waiting", "QA authorized · Verify target commit in the plan"];
		case "verified":
			return [
				"done",
				`Verified on ${target}${target === "main" || inMain == null ? "" : inMain ? " · In local main" : " · Not yet in local main"}`,
			];
		default:
			return ["waiting", "Open the plan to check final QA"];
	}
}

function planStatus(plan, children, group) {
	if (plan.pending && !plan.assignments.length)
		return ["decision", "Plan awaiting approval"];
	if (
		!plan.pending &&
		["running", "previous", "failed", "verified"].includes(
			plan.qaProgress?.state,
		)
	)
		return qaStatus(plan.qaProgress);
	if (plan.verification === "failed")
		return ["failed", "Final verification failed"];
	if (plan.verification === "verified" && !plan.pending)
		return ["done", "Verified on target"];
	const counts = new Map();
	for (const child of children) {
		const state =
			child.status === "done" ? "done" : (child.category ?? group(child));
		counts.set(state, (counts.get(state) ?? 0) + 1);
	}
	const done = counts.get("done") ?? 0;
	const active = stages.filter(([key]) => counts.has(key));
	const summary = [
		`${done} of ${children.length} done`,
		...active.map(
			([key, label]) =>
				`${counts.get(key)} ${key === "decision" && counts.get(key) === 1 ? "needs input" : label}`,
		),
	];
	if (plan.pending)
		return [
			"decision",
			`Revised plan awaiting approval · ${summary.join(" · ")}`,
		];
	if (!active.length) return qaStatus(plan.qaProgress);
	return [active[0][0], summary.join(" · ")];
}

function dependencyText(edges, titles, reasons = []) {
	return edges
		.map(({ id, when }) => {
			const title = titles.get(id) ?? "another objective";
			const condition =
				{
					integrated: "integration",
					done: "acceptance",
					merged: "merge",
					ready: "review",
				}[when] ?? when.replace(/^signal:/, "");
			const reason = reasons
				.find((text) => text.startsWith(`${id}: `))
				?.slice(id.length + 2);
			return `${title} (${condition}${reason ? ` · ${reason}` : ""})`;
		})
		.join(", ");
}

// Membership comes only from an approved assignment. A dependency never reparents work.
export function objectiveTree({ objectives, requests, plans, items }, group) {
	const titles = new Map(objectives.map((job) => [job.id, job.title]));
	const jobs = new Map(
		objectives.map((job) => {
			const pending = job.gate?.waitsFor.filter(
				(edge) =>
					!job.gate.proofs.some(
						(proof) => proof.id === edge.id && proof.when === edge.when,
					),
			);
			const waiting = pending?.length
				? dependencyText(pending, titles, job.blockedBy)
				: "";
			return [job.id, { ...job, path: objectiveHref(job.id), waiting }];
		}),
	);
	const byRequest = new Map(plans.map((plan) => [plan.request, plan]));
	const nested = new Set();
	const roots = requests.map((request) => {
		const path = requestHref(request.id);
		const title = messageTitle(request.text);
		const single = jobs.get(request.objective);
		if (single) {
			nested.add(single.id);
			return { ...single, request, path };
		}
		const plan = byRequest.get(request.id);
		if (!plan) {
			const [category, signal] = intakeStatus(request, items);
			return { path, title, request, category, signal };
		}
		for (const id of plan.superseded) nested.add(id);
		const proposed = new Map(
			plan.proposed.map((child) => [child.key, messageTitle(child.intent)]),
		);
		const children = plan.assignments.length
			? plan.assignments.map(({ key, objective }) => {
					nested.add(objective);
					return (
						jobs.get(objective) ?? {
							title: key,
							category: "stopped",
							signal: "Unavailable",
						}
					);
				})
			: plan.proposed.map((child) => ({
					title: proposed.get(child.key),
					category: "queued",
					signal: child.waitsFor.length
						? `Depends on ${dependencyText(child.waitsFor, proposed)}`
						: "Proposed",
				}));
		const [category, signal] = planStatus(plan, children, group);
		const byId = new Map(children.map((job) => [job.id, job]));
		const ordered = new Set();
		function add(child) {
			if (ordered.has(child)) return;
			for (const edge of child.gate?.waitsFor ?? []) {
				const prerequisite = byId.get(edge.id);
				if (prerequisite) add(prerequisite);
			}
			ordered.add(child);
		}
		for (const child of children) add(child);
		return {
			path,
			title: plan.title,
			request,
			plan,
			category,
			signal,
			children: [...ordered],
			createdOrder: Math.max(
				0,
				...children.map((job) => job.createdOrder ?? 0),
			),
		};
	});
	return [...roots, ...[...jobs.values()].filter((job) => !nested.has(job.id))];
}
