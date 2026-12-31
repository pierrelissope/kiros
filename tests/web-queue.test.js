import { expect, test } from "bun:test";
import { chatAttachments } from "../web/attachments.js";
import { blockingDecisions, inboxView } from "../web/inbox.js";
import { objectiveTree } from "../web/objective-tree.js";
import { newestFirst, objectiveGroup } from "../web/ui.js";

const sortedIds = (group, jobs) =>
	jobs.sort((a, b) => newestFirst(a, b, group)).map((job) => job.id);

test("Merged uses GitHub merge times and creation order for undated objectives", () => {
	const merged = (id, createdOrder, completedOrder, date = {}) => ({
		id,
		status: "done",
		createdOrder,
		completedOrder,
		pullRequest: { state: "merged", ...date },
	});
	expect(
		sortedIds("merged", [
			merged("earlier-merge", 2, 6, { mergedAt: "2026-01-01T12:00:00Z" }),
			merged("missing-date", 4, 5),
			merged("latest-merge", 1, 3, { mergedAt: "2026-01-02T12:00:00Z" }),
			merged("null-date", 3, 4, { mergedAt: null }),
			merged("invalid-date", 5, 2, { mergedAt: "invalid" }),
			merged("latest-merge-tie", 6, 1, { mergedAt: "2026-01-02T12:00:00Z" }),
		]),
	).toEqual([
		"latest-merge-tie",
		"latest-merge",
		"earlier-merge",
		"invalid-date",
		"missing-date",
		"null-date",
	]);
});

for (const group of ["done", "pr-open", "pr-attention"]) {
	test(`${group} uses acceptance order and falls back to creation order`, () => {
		expect(
			sortedIds(group, [
				{ id: "accepted-first", createdOrder: 2, completedOrder: 3 },
				{ id: "legacy-first", createdOrder: 3 },
				{ id: "accepted-last", createdOrder: 1, completedOrder: 4 },
				{ id: "legacy-last", createdOrder: 4, completedOrder: null },
			]),
		).toEqual([
			"accepted-last",
			"accepted-first",
			"legacy-last",
			"legacy-first",
		]);
	});
}

test("In review uses review order and falls back to creation order", () => {
	expect(
		sortedIds("review", [
			{ id: "reviewed-first", phase: "ready", createdOrder: 2, reviewOrder: 3 },
			{ id: "legacy-first", phase: "ready", createdOrder: 3 },
			{
				id: "reviewed-last",
				phase: "needs_attention",
				createdOrder: 1,
				reviewOrder: 4,
			},
			{ id: "legacy-last", phase: "ready", createdOrder: 4, reviewOrder: null },
		]),
	).toEqual(["reviewed-last", "reviewed-first", "legacy-last", "legacy-first"]);
});

test("Needs you uses creation order even when an objective has a review", () => {
	expect(
		sortedIds("decision", [
			{ id: "older", phase: "ready", createdOrder: 1, reviewOrder: 3 },
			{ id: "newer", phase: "executing", createdOrder: 2 },
		]),
	).toEqual(["newer", "older"]);
});

test("updates and practice suggestions stay accessible outside the decision count", () => {
	const notice = { kind: "notice", priority: "normal", text: "Update" };
	const critical = { ...notice, priority: "critical", text: "Urgent" };
	const decision = { kind: "decision", text: "Approve scope" };
	const suggestion = { kind: "improvement", text: "Share a fixture" };
	const items = [notice, critical, decision, suggestion];
	expect(blockingDecisions(items)).toEqual([decision]);
	const html = inboxView(items, []);
	expect(html).toContain('class="total">1');
	expect(html.indexOf("Approve scope")).toBeLessThan(
		html.indexOf('id="notifications"'),
	);
	expect(html.indexOf("Urgent")).toBeGreaterThan(
		html.indexOf('id="notifications"'),
	);
	expect(html.indexOf("Share a fixture")).toBeGreaterThan(
		html.indexOf('id="practice-suggestions"'),
	);
});

test("chat carries recent attachments within budget and reserves room for the current turn", () => {
	const mib = 1024 * 1024;
	const items = Array.from({ length: 10 }, (_, index) => ({
		id: `00000000-0000-0000-0000-${String(index).padStart(12, "0")}`,
		size: 5 * mib,
	}));
	const [old, ...recent] = items;
	const current = recent.pop();
	const previous = new Map(items.map((item) => [item.id, item]));
	const text = ({ id }) => `Ref [attachment:${id}]`;
	const context = chatAttachments(recent.map(text), [current], previous);
	expect(context.fileIds).toEqual([
		current.id,
		recent.at(-1).id,
		recent.at(-2).id,
	]);
	expect(context.fileIds).not.toContain(old.id);
	expect(context.history[0]).toBe("Ref [Earlier attachment omitted]");
	expect(context.history.at(-1)).toBe(text(recent.at(-1)));
});

test("one ask stays visible through planning, partial work and target verification", () => {
	const data = {
		items: [],
		objectives: [],
		requests: [
			{ id: "ask", text: "Ship exports", route: { kind: "initiative" } },
		],
		plans: [
			{
				id: "delivery",
				request: "ask",
				title: "Export orders",
				pending: true,
				assignments: [],
				superseded: [],
				proposed: [
					{ key: "api", intent: "Build API", waitsFor: [] },
					{
						key: "button",
						intent: "Add button",
						waitsFor: [{ id: "api", when: "done" }],
					},
				],
			},
		],
	};
	const tree = () => objectiveTree(data, (job) => objectiveGroup(job));
	const [draft] = tree();
	expect(draft.path).toBe("#request/ask");
	expect(draft.category).toBe("decision");
	expect(draft.children[1].signal).toContain("Build API");
	const plan = data.plans[0];
	plan.pending = false;
	plan.proposed = [];
	plan.assignments = [
		{ key: "button", objective: "obj2" },
		{ key: "api", objective: "obj1" },
	];
	const gate = { waitsFor: [{ id: "obj1", when: "done" }], proofs: [] };
	const api = {
		id: "obj1",
		title: "Build API",
		status: "active",
		phase: "executing",
	};
	const button = {
		id: "obj2",
		title: "Add button",
		status: "queued",
		phase: "waiting",
		gate,
	};
	data.objectives.push(api, button);
	expect(tree()).toHaveLength(1);
	const [active] = tree();
	expect(active.signal).toBe("0 of 2 done · 1 running · 1 waiting");
	expect(active.children.map((job) => job.id)).toEqual(["obj1", "obj2"]);
	expect(active.children[1].waiting).toContain("Build API");
	plan.pending = true;
	expect(tree()[0].signal).toContain("1 running");
	plan.pending = false;
	api.status = "done";
	gate.proofs.push({ id: "obj1", when: "done" });
	button.status = "done";
	expect(tree()[0].children[1].waiting).toBe("");
	expect(tree()[0].category).toBe("waiting");
	plan.verification = "failed";
	expect(tree()[0].category).toBe("failed");
	plan.verification = "verified";
	expect(tree()[0].category).toBe("done");
});

test("admission preserves the original ask and leaves unrelated prerequisites separate", () => {
	const prerequisite = {
		id: "other",
		title: "Publish data",
		phase: "executing",
	};
	const work = {
		id: "assigned",
		title: "Download report",
		phase: "waiting",
		gate: { waitsFor: [{ id: "other", when: "merged" }], proofs: [] },
	};
	const [single, direct] = objectiveTree(
		{
			items: [],
			plans: [],
			objectives: [prerequisite, work],
			requests: [{ id: "ask", text: "Export a report", objective: work.id }],
		},
		objectiveGroup,
	);
	expect(single.path).toBe("#request/ask");
	expect(single.title).toBe(work.title);
	expect(single.waiting).toContain(prerequisite.title);
	expect(single.children).toBeUndefined();
	expect(direct.path).toBe("#objective/other");
});
