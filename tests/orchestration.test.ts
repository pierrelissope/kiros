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

test("an initiative approves one graph revision and replaces just the affected dependency chain", () => {
	const f = fixture();
	try {
		const api = f.connect();
		const id = "release";
		api("project.configure", {
			practices: { instructions: "", checks: [] },
			storage: "local",
		});
		api("request.submit", { id, text: "Ship the dashboard and inbox." });
		api("request.route", {
			id,
			revision: 0,
			route: {
				kind: "initiative",
				proposal: "Design, API, dashboard and inbox.",
				rationale: "They have distinct approval and integration requirements.",
				evidence: ["Design needs approval before use."],
			},
		});
		const graph = {
			title: "Dashboard and inbox",
			coordinator: "Release owner",
			target: "main",
			members: [
				{
					key: "design",
					intent: "Design the components.",
					acceptance: "Human acceptance.",
				},
				{
					key: "api",
					intent: "Ship the API.",
					acceptance: "API is integrated.",
				},
				{
					key: "dashboard",
					intent: "Use the components and API.",
					acceptance: "Dashboard works.",
					waitsFor: [
						{ id: "design", when: "done" },
						{ id: "api", when: "integrated" },
					],
				},
				{
					key: "inbox",
					intent: "Use the components.",
					acceptance: "Inbox works.",
					waitsFor: [{ id: "design", when: "done" }],
				},
			],
		};
		const propose = { id, request: id, requestRevision: 1, revision: 0 };
		expect(() =>
			api("initiative.propose", {
				...propose,
				graph: {
					...graph,
					members: [
						...graph.members.slice(1),
						{ ...graph.members[0], waitsFor: ["inbox"] },
					],
				},
			}),
		).toThrow("cycle");
		api("initiative.propose", { ...propose, graph });
		expect(api("objective.list")).toHaveLength(0);
		const approval = {
			id,
			revision: 1,
			evidence: "Approved the independent milestones in revision 1.",
		};
		const first = api("initiative.approve", approval);
		expect(f.connect()("initiative.approve", approval)).toEqual(first);
		expect(api("objective.list")).toHaveLength(4);
		type Initiative = {
			members: {
				id: string;
				key: string;
				source: string | null;
				gate: { open: boolean; reasons: string[] };
			}[];
		};
		const active = () => (api("initiative.get", { id }) as Initiative).members;
		const member = (key: string) => {
			const match = active().find((item) => item.key === key);
			if (!match) throw Error(`Missing member ${key}`);
			return match;
		};
		const design = member("design").id;
		const dashboard = member("dashboard").id;
		const inbox = member("inbox").id;
		const apiId = member("api").id;
		expect(member("dashboard").gate).toMatchObject({
			open: false,
			reasons: expect.arrayContaining([
				expect.stringContaining(design),
				expect.stringContaining(apiId),
			]),
		});
		expect(member("api").gate.open).toBe(true);
		api("objective.start", { id: design });
		api("objective.finish", {
			id: design,
			body: "Component review.",
			deliverables: ["report"],
		});
		expect(member("inbox").gate).toMatchObject({
			open: false,
			reasons: [expect.stringContaining("waiting for review acceptance")],
		});
		const saved = api("result.get", { id: design }) as { number: number };
		api("objective.complete", { id: design, review: saved.number });
		expect(member("inbox").gate.open).toBe(true);
		expect(member("dashboard").gate.open).toBe(false);
		api("initiative.propose", {
			...propose,
			revision: 1,
			graph: {
				...graph,
				members: [
					...graph.members.slice(1),
					{
						...graph.members[0],
						acceptance: "Human acceptance and high contrast.",
					},
				],
			},
		});
		expect(() => api("initiative.approve", approval)).toThrow(
			"current revision",
		);
		api("initiative.approve", {
			...approval,
			revision: 2,
			evidence: "Approved the high contrast requirement.",
		});
		expect(member("api").id).toBe(apiId);
		expect(member("design")).toMatchObject({ source: design });
		expect(member("dashboard")).toMatchObject({
			source: dashboard,
			gate: { open: false },
		});
		expect(member("inbox")).toMatchObject({
			source: inbox,
			gate: { open: false },
		});
		expect(() => api("objective.run", { id: inbox })).toThrow("superseded");
		const events = f.connect()("initiative.events", { id }) as {
			number: number;
			kind: string;
		}[];
		expect(events.map(({ kind }) => kind)).toEqual([
			"proposed",
			"approved",
			"status",
			"review",
			"status",
			"status",
			"proposed",
			"approved",
		]);
		expect(
			api("initiative.events", { id, after: events.at(-2)?.number }),
		).toEqual(events.slice(-1));
		expect(api("result.get", { id: design })).toMatchObject({
			review: "Component review.",
		});
	} finally {
		f.close();
	}
});
