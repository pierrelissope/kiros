import { expect, test } from "bun:test";
import { inboxView, needsAttention } from "../web/inbox.js";
import { newestFirst } from "../web/ui.js";

test("sort by GitHub merge, then acceptance, review or creation within a group", () => {
	const a = { status: "done", createdOrder: 1, completedOrder: 4 };
	const b = { status: "done", createdOrder: 2, completedOrder: 3 };
	const merged = (job, day) => ({
		...job,
		pullRequest: { state: "merged", mergedAt: `2026-01-0${day}T12:00:00Z` },
	});
	expect([merged(a, 1), merged(b, 2)].sort(newestFirst)[0].createdOrder).toBe(
		2,
	);
	expect([b, a].sort(newestFirst)).toEqual([a, b]);
	expect(
		[
			{ phase: "ready", reviewOrder: 3 },
			{ phase: "ready", reviewOrder: 4 },
		].sort(newestFirst)[0].reviewOrder,
	).toBe(4);
	expect(
		[{ createdOrder: 1 }, { createdOrder: 2 }].sort(newestFirst)[0]
			.createdOrder,
	).toBe(2);
});
test("ordinary notices stay accessible outside the action count", () => {
	const notice = { kind: "notice", priority: "normal", text: "Update" };
	const critical = { ...notice, priority: "critical", text: "Urgent" };
	expect(
		[notice, critical, { kind: "decision" }, { kind: "improvement" }].filter(
			needsAttention,
		),
	).toHaveLength(3);
	const html = inboxView([notice, critical], []);
	expect(html).toContain('class="total">1');
	expect(html.indexOf("Urgent")).toBeLessThan(
		html.indexOf('id="notifications"'),
	);
	expect(html).toContain("Notifications (1)");
	expect(html).toContain("Update");
});
