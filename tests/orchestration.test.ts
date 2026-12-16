import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Kiros } from "../src/core";
import { git } from "../src/project";

function fixture() {
	const root = mkdtempSync(join(tmpdir(), "kiros-orchestration-test-"));
	git(root, "init", "-q", "-b", "main");
	git(root, "config", "user.name", "Operator");
	git(root, "config", "user.email", "operator@localhost");
	git(root, "commit", "--allow-empty", "-qm", "Initial commit");
	const clients: Kiros[] = [];
	function connect() {
		const core = new Kiros(root);
		clients.push(core);
		return (method: string, params = {}) => core.call({ method, params });
	}
	return {
		root,
		connect,
		close() {
			for (const core of clients) core.close();
			rmSync(root, { force: true, recursive: true });
		},
	};
}

test("triage retains complete requests, distinguishes all routes, and only admits actionable single-objective work", () => {
	const f = fixture();
	try {
		const api = f.connect();
		const routes = [
			{
				kind: "available",
				demonstration: "Version 3 prints the requested report.",
			},
			{ kind: "existing", objective: "previous" },
			{
				kind: "reproduced",
				scenario: "The workspace reload drops the sort.",
				regressionCheck: "Reload the saved sort.",
			},
			{
				kind: "unreproduced",
				report:
					"Tried version 3 on two sample projects without the reported failure.",
			},
			{
				kind: "decision",
				question: "Who can see it?",
				options: ["Owners", "Team"],
			},
			{
				kind: "prototype",
				question: "Can the CLI resume after a failed launch?",
			},
			{
				kind: "objective",
				acceptance: "The completed spec requires saved sorting.",
			},
			{
				kind: "initiative",
				proposal:
					"Design approval before dashboard and inbox. API can proceed.",
			},
		] as const;
		api("objective.add", { id: "previous", intent: "Previous work" });
		for (const route of routes) {
			const id = route.kind;
			const original = {
				id,
				text: "  Preserve the submitted request.\n",
				attachments: ["requirements.md"],
				requirements: ["Keep old results visible."],
				decisions: ["The review is HTML."],
			};
			expect(api("request.submit", original)).toMatchObject({
				...original,
				revision: 0,
			});
			expect(() =>
				api("request.submit", { ...original, text: "Changed content" }),
			).toThrow("different submission");
			const proposed = {
				...route,
				rationale: "Reviewed installed behavior and active work.",
				evidence: ["Checked the sandbox fixture."],
			};
			const routed = api("request.route", { id, revision: 0, route: proposed });
			expect(routed).toMatchObject({ route: proposed, revision: 1 });
			expect(
				api("request.route", { id, revision: 0, route: proposed }),
			).toEqual(routed);
			expect(() =>
				api("request.route", {
					id,
					revision: 0,
					route: { ...proposed, rationale: "Stale edit" },
				}),
			).toThrow("current revision");
			const admit = { id, revision: 1 };
			if (route.kind === "objective" || route.kind === "reproduced") {
				const result = api("request.admit", admit) as { objective: string };
				expect(f.connect()("request.admit", admit)).toEqual(result);
				expect(api("objective.get", { id: result.objective })).toMatchObject({
					status: "queued",
					intent: expect.stringContaining(
						route.kind === "objective"
							? route.acceptance
							: route.regressionCheck,
					),
					owner: null,
				});
			} else {
				expect(() => api("request.admit", admit)).toThrow(
					"single-objective route",
				);
			}
		}
		expect(api("objective.list")).toHaveLength(3);
		expect(api("request.list")).toHaveLength(routes.length);
	} finally {
		f.close();
	}
});
