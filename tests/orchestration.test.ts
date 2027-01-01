import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Kiros } from "../src/core";
import { git } from "../src/project";

function fixture() {
	const root = mkdtempSync(join(tmpdir(), "kiros-orchestration-test-"));
	const previousPath = process.env.PATH;
	const previousCatalog = process.env.KIROS_HOME;
	process.env.PATH = "/usr/bin:/bin";
	process.env.KIROS_HOME = join(root, ".git", "catalog");
	for (const executable of ["hc", "codex", "claude"])
		if (Bun.which(executable, { PATH: process.env.PATH }))
			throw Error(
				`The orchestration fixture unexpectedly resolves ${executable}.`,
			);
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
		overview: () => clients[0].overview(),
		state: () => clients[0].state,
		close() {
			for (const core of clients) core.close();
			if (previousPath === undefined) delete process.env.PATH;
			else process.env.PATH = previousPath;
			if (previousCatalog === undefined) delete process.env.KIROS_HOME;
			else process.env.KIROS_HOME = previousCatalog;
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

test("an initiative approves one graph revision and replaces just the affected dependency chain", async () => {
	const f = fixture();
	try {
		const api = f.connect();
		const id = "release";
		api("project.configure", {
			practices: { instructions: "", checks: [] },
			storage: "local",
		});
		api("review.configure", {
			initiatives: false,
			allPullRequests: false,
			previous: api("review.policy"),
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
		expect(api("initiative.get", { id })).toMatchObject({
			qaPlan: {
				authorized: false,
				missing: expect.arrayContaining([
					expect.stringContaining("combined target acceptance scenario"),
				]),
			},
		});
		expect(() =>
			api("initiative.qaAuthorize", { id, revision: 1, commands: [] }),
		).toThrow("target check");

		expect(() =>
			api("request.route", {
				id,
				revision: 1,
				route: {
					kind: "objective",
					acceptance: "Duplicate launch.",
					rationale: "Stale reroute.",
					evidence: ["Same request."],
				},
			}),
		).toThrow("initiative proposal");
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
		const main = git(f.root, "rev-parse", "main").trim();
		git(f.root, "switch", "-qc", "alternate");
		git(f.root, "commit", "--allow-empty", "-qm", "Diverge from target");
		expect(api("objective.start", { id: design })).toMatchObject({
			base: main,
			branch: "main",
		});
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
		const waiting = Bun.spawn(
			[
				process.execPath,
				resolve(import.meta.dir, "../src/cli.ts"),
				"initiative-wait",
				id,
				String(events.at(-1)?.number),
			],
			{ cwd: f.root, stdout: "pipe", stderr: "pipe" },
		);
		try {
			expect(
				await Promise.race([waiting.exited, Bun.sleep(200).then(() => null)]),
			).toBeNull();
			api("decision.ask", {
				id: apiId,
				text: "Confirm API scope?",
				evidence: "API remains independent.",
			});
			expect(
				api("initiative.events", { id, after: events.at(-1)?.number }),
			).toMatchObject([{ kind: "decision", objective: apiId }]);
			const code = await Promise.race([
				waiting.exited,
				Bun.sleep(2000).then(() => -1),
			]);
			expect(code).toBe(0);
			expect(
				JSON.parse(await new Response(waiting.stdout).text()),
			).toMatchObject([{ kind: "decision", objective: apiId }]);
		} finally {
			if (waiting.exitCode === null) waiting.kill();
		}
	} finally {
		f.close();
	}
});

function mockTerminals(root: string) {
	const state = join(root, ".git", "terminal-fixture.json");
	for (const runtime of ["codex", "claude"])
		writeFileSync(join(root, runtime), "#!/bin/sh\nexit 0", {
			mode: 0o755,
		});
	writeFileSync(
		join(root, "hc"),
		`#!${process.execPath}
import { readFileSync, writeFileSync, existsSync } from "node:fs";
const store = ${JSON.stringify(state)};
const rows = existsSync(store) ? JSON.parse(readFileSync(store)) : [];
const [command, ...args] = process.argv.slice(2);
if (command === "run") {
	const option = (name) => args[args.indexOf(name) + 1];
	const row = { address: "t" + (rows.length + 1), state: "live", name: option("--name"), labels: { "kiros-owner": option("--label").split("=")[1] }, argv: args.slice(args.indexOf("--") + 1) };
	rows.push(row);
	writeFileSync(store, JSON.stringify(rows));
	console.log(JSON.stringify(row));
} else if (command === "get") {
	const row = rows.find((item) => item.address === args.at(-1) || item.name === args.at(-1));
	if (row) console.log(JSON.stringify(row));
	else { console.error(JSON.stringify({ error: { kind: "not_found" } })); process.exit(1); }
} else process.exit(1);
`,
		{ mode: 0o755 },
	);

	return state;
}

async function cli(
	root: string,
	method: string,
	params = {},
	path = `${root}:${process.env.PATH}`,
) {
	const proc = Bun.spawn(
		[process.execPath, resolve(import.meta.dir, "../src/cli.ts"), "api"],
		{
			cwd: root,
			env: {
				...process.env,
				PATH: path,
				KIROS_HOME: join(root, ".git", "catalog"),
			},
			stdin: new Blob([JSON.stringify({ method, params })]),
			stdout: "pipe",
			stderr: "pipe",
		},
	);
	const [code, output, error] = await Promise.all([
		proc.exited,
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
	]);
	if (code !== 0) throw Error(error);
	return JSON.parse(output);
}

test("dispatch reserves review capacity, holds unattended launches, and recovers after reconnect", async () => {
	const f = fixture();
	try {
		const api = f.connect();
		api("project.configure", {
			practices: { instructions: "", checks: [] },
			storage: "local",
		});
		const state = mockTerminals(f.root);
		const run = (id?: string) => cli(f.root, "dispatch.run", { id });
		for (const id of ["held", "a", "b", "c"])
			api("objective.add", { id, intent: id });
		api("dispatch.enqueue", {
			id: "held",
			mode: "unattended",
			runtime: "claude",
		});
		api("dispatch.enqueue", { id: "a" });
		api("dispatch.enqueue", { id: "b" });
		api("dispatch.enqueue", { id: "c" });
		const systemPath = "/usr/bin:/bin";
		const noRuntime = Bun.spawnSync(
			[
				process.execPath,
				"-e",
				"if (Bun.which('hc') || Bun.which('codex')) process.exit(1)",
			],
			{
				env: { ...process.env, PATH: systemPath },
			},
		);
		expect(noRuntime.exitCode).toBe(0);
		await expect(
			cli(f.root, "dispatch.run", { id: "a" }, systemPath),
		).rejects.toThrow("Install Herdr Core");
		expect(api("dispatch.status")).toMatchObject({
			authors: 0,
			tickets: expect.arrayContaining([
				expect.objectContaining({ objective: "a", state: "queued" }),
			]),
		});
		expect(api("dispatch.status")).toMatchObject({
			total: 3,
			review: 1,
			availability: "unknown",
			tickets: [
				expect.objectContaining({
					objective: "held",
					blocked: expect.stringContaining("no-overage"),
				}),
				expect.anything(),
				expect.anything(),
				expect.anything(),
			],
		});
		const attempts = await Promise.allSettled([run("a"), run("a")]);
		expect(
			attempts.some(
				(attempt) =>
					attempt.status === "fulfilled" && attempt.value.objective === "a",
			),
		).toBe(true);
		expect(JSON.parse(readFileSync(state, "utf8"))).toHaveLength(1);
		expect(await run()).toMatchObject({
			objective: "b",
			owner: { runtime: "codex" },
		});
		expect(await run()).toMatchObject({ objective: null, authors: 2 });
		await cli(f.root, "objective.finish", {
			id: "a",
			body: "Finished work.",
			deliverables: ["report"],
		});
		expect(api("objective.get", { id: "c" })).toMatchObject({
			owner: { address: "t3", runtime: "codex" },
		});
		expect(api("objective.get", { id: "held" })).toMatchObject({ owner: null });
		api("dispatch.enqueue", { id: "held", runtime: "claude", mode: "manual" });
		await cli(f.root, "objective.finish", {
			id: "b",
			body: "Finished work.",
			deliverables: ["report"],
		});
		expect(api("objective.get", { id: "held" })).toMatchObject({
			owner: { address: "t4", runtime: "claude" },
		});
		expect(JSON.parse(readFileSync(state, "utf8"))).toHaveLength(4);
	} finally {
		f.close();
	}
});

test("the latest result reports managed reviewer activity without granting approval", async () => {
	const f = fixture();
	try {
		const api = f.connect();
		const id = "release";
		api("project.configure", {
			practices: { instructions: "", checks: ["true"] },
			storage: "local",
		});
		api("review.configure", {
			initiatives: true,
			allPullRequests: true,
			previous: api("review.policy"),
		});
		api("objective.add", { id, intent: "Ship release notes" });
		api("objective.start", { id });
		const { number } = api("objective.finish", {
			id,
			body: "Release notes",
			deliverables: ["pr"],
		}) as { number: number };
		const terminals = mockTerminals(f.root);
		const session = await cli(f.root, "review.launch", { id, result: number });
		expect(api("objective.get", { id })).toMatchObject({
			acceptance: {
				number,
				required: true,
				eligible: false,
				review: "running",
				reviewObjective: session.objective,
				reviewer: session.owner.address,
				checks: "passed",
			},
		});
		writeFileSync(terminals, "[]");
		await cli(f.root, "objective.stop", { id: session.objective });
		expect(api("objective.get", { id })).toMatchObject({
			acceptance: { number, eligible: false, review: "failed" },
		});
		expect(() => api("objective.complete", { id, review: number })).toThrow(
			"independent review",
		);
	} finally {
		f.close();
	}
});

test("legacy policies preserve independent review for eligible PRs after restart", () => {
	const f = fixture();
	try {
		const api = f.connect();
		api("project.configure", {
			practices: { instructions: "", checks: [] },
			storage: "local",
		});
		const id = "tests";
		api("objective.add", {
			id,
			intent: "Check date formatting",
			deliverables: ["pr"],
		});
		const { workspace } = api("objective.start", { id }) as {
			workspace: string;
		};
		writeFileSync(
			join(workspace, "date.test.ts"),
			"expect(1970).toBe(1970);\n",
		);
		git(workspace, "add", "date.test.ts");
		git(workspace, "commit", "-qm", "test: check dates");
		const { number } = api("objective.finish", {
			id,
			body: "Date checks.",
		}) as { number: number };
		const db = new Database(join(f.state(), "core.sqlite3"));
		try {
			db.run("INSERT INTO independent_review_policy VALUES(1,0,5)");
			db.run("INSERT INTO pr_risk_policy VALUES(1,?)", [
				JSON.stringify({
					mode: "automatic",
					mergeBelow: 3,
					lowRiskPaths: [],
					humanReviewPaths: ["protected/"],
					disabledLevels: [],
				}),
			]);
		} finally {
			db.close();
		}
		const read = f.connect();
		const previous = read("review.policy");
		expect(previous).toEqual({ initiatives: false, allPullRequests: true });
		expect(read("result.get", { id })).toMatchObject({
			risk: {
				disposition: "auto-merge-eligible",
				policy: {
					mode: "automatic",
					allowTestsAndRenames: true,
					humanReviewPaths: ["protected/"],
				},
			},
		});
		expect(read("review.status", { id, result: number })).toMatchObject({
			required: true,
		});
		expect(() => read("objective.complete", { id, review: number })).toThrow(
			"independent review",
		);
		expect(() =>
			read("review.configure", {
				previous,
				initiatives: false,
				riskAtOrAbove: null,
			}),
		).toThrow();
		read("review.configure", {
			previous,
			initiatives: false,
			allPullRequests: false,
		});
		expect(f.connect()("review.status", { id, result: number })).toMatchObject({
			required: false,
		});
	} finally {
		f.close();
	}
});

test("an independent reviewer finds a real defect and verifies the corrected saved version", async () => {
	const f = fixture();
	const oldTerminal = process.env.HC_TERMINAL_ID;
	try {
		const api = f.connect();
		const id = "release";
		api("project.configure", {
			practices: { instructions: "", checks: [] },
			storage: "local",
		});
		api("review.configure", {
			initiatives: true,
			allPullRequests: true,
			previous: api("review.policy"),
		});
		const standalone = { id: "report-only" };
		api("objective.add", {
			...standalone,
			intent: "Describe the existing behavior.",
		});
		api("objective.start", standalone);
		const manual = api("objective.finish", {
			...standalone,
			body: "Existing behavior.",
			deliverables: ["report"],
		}) as { number: number };
		expect(api("objective.get", standalone)).toMatchObject({
			acceptance: {
				number: manual.number,
				eligible: true,
				review: "not_required",
				checks: "none",
				integrated: null,
			},
		});
		expect(
			api("objective.complete", { ...standalone, review: manual.number }),
		).toMatchObject({ status: "done" });
		api("request.submit", { id, text: "Provide total." });
		api("request.route", {
			id,
			revision: 0,
			route: {
				kind: "initiative",
				proposal: "Supply a value.",
				rationale: "Report on a release candidate.",
				evidence: ["Release needs independent verification."],
			},
		});
		api("initiative.propose", {
			id,
			request: id,
			requestRevision: 1,
			revision: 0,
			graph: {
				title: "Report total",
				coordinator: "Operator",
				target: "main",
				members: [
					{ key: "total", intent: "Write total", acceptance: "Total is 4." },
				],
			},
		});
		const approved = api("initiative.approve", {
			id,
			revision: 1,
			evidence: "Approved scope.",
		}) as { revisions: { assignments: { objective: string }[] }[] };
		const task = approved.revisions[0].assignments[0].objective;
		const session = { id: task };
		const { workspace } = api("objective.start", session) as {
			workspace: string;
		};
		const file = join(workspace, "total.txt");
		writeFileSync(file, "3\n");
		git(workspace, "add", "total.txt");
		git(workspace, "commit", "-qm", "Write total");
		process.env.HC_TERMINAL_ID = "tauthor";
		const first = api("objective.finish", {
			...session,
			body: "Total produced.",
			deliverables: ["report"],
		}) as { number: number };
		const acceptance = (expected: object) =>
			expect(api("objective.get", session)).toMatchObject({
				acceptance: expected,
			});
		acceptance({
			number: first.number,
			eligible: false,
			review: "required",
			integrated: false,
		});
		expect(() =>
			api("objective.complete", { ...session, review: first.number }),
		).toThrow("independent review");
		process.env.HC_TERMINAL_ID = "toperator";
		expect(() =>
			api("review.assign", {
				...session,
				result: first.number,
				reviewer: "tauthor",
			}),
		).toThrow("distinct");
		const assign = (result: number) =>
			api("review.assign", { ...session, result, reviewer: "treviewer" }) as {
				digest: string;
			};
		api("review.assign", {
			...session,
			result: first.number,
			reviewer: "tmissing",
		});
		const round = api("review.assign", {
			...session,
			result: first.number,
			reviewer: "treviewer",
			previous: "tmissing",
			evidence: "First reviewer unavailable.",
		}) as { digest: string };
		acceptance({ eligible: false, review: "queued", reviewer: "treviewer" });
		process.env.HC_TERMINAL_ID = "tmissing";
		expect(() =>
			api("review.checkout", { ...session, result: first.number }),
		).toThrow("assigned terminal");
		process.env.HC_TERMINAL_ID = "treviewer";
		const checkout = api("review.checkout", {
			...session,
			result: first.number,
		}) as { workspace: string };
		expect(checkout.workspace).not.toBe(workspace);
		expect(checkout.workspace.split("/")).not.toContain(".git");
		const observed = readFileSync(
			join(checkout.workspace, "total.txt"),
			"utf8",
		).trim();
		process.env.HC_TERMINAL_ID = "toperator";
		expect(observed).toBe("3");
		const finding = {
			...session,
			result: first.number,
			digest: round.digest,
			verdict: "changes",
			evidence: "Read the checked-out saved file.",
			findings: [
				{
					severity: "blocking",
					text: "Expected total 4.",
					evidence: `Observed ${observed}.`,
				},
			],
		};
		expect(() => api("review.submit", finding)).toThrow("assigned reviewer");
		process.env.HC_TERMINAL_ID = "treviewer";
		expect(api("review.submit", finding)).toMatchObject({ verdict: "changes" });
		process.env.HC_TERMINAL_ID = "toperator";
		acceptance({
			eligible: false,
			review: "changes_requested",
			findings: ["Expected total 4."],
		});
		expect(
			api("review.arbitrate", {
				...session,
				result: first.number,
				arbitration: "The expected total is four. Request correction.",
			}),
		).toMatchObject({ verdict: "changes" });
		expect(() =>
			api("objective.complete", { ...session, review: first.number }),
		).toThrow("independent review");
		process.env.HC_TERMINAL_ID = "tauthor";
		api("review.respond", {
			...session,
			result: first.number,
			response: "Confirmed the expected total.",
		});
		api("review.correct", {
			...session,
			result: first.number,
			correction: "Use the expected total of 4.",
		});
		mockTerminals(f.root);
		expect(await cli(f.root, "review.resume", session)).toMatchObject({
			dispatch: "sent",
		});
		api("objective.plan", {
			...session,
			playbook: "bug-fix",
			followUpOf: first.number,
			steps: [{ id: "correction", title: "Correct the total" }],
		});
		api("step.start", { ...session, step: "correction" });
		acceptance({ eligible: false, review: "correcting" });
		writeFileSync(file, "4\n");
		git(workspace, "commit", "-qam", "Correct total");
		api("step.done", {
			...session,
			step: "correction",
			evidence: "Read back total 4.",
		});
		const next = api("objective.finish", {
			...session,
			body: "Corrected the total.",
			deliverables: ["report"],
		}) as { number: number };
		expect(() => api("review.submit", finding)).toThrow("latest saved result");
		acceptance({
			number: next.number,
			eligible: false,
			review: "required",
			findings: [],
		});
		const corrected = assign(next.number);
		const total = readFileSync(file, "utf8").trim();
		expect(total).toBe("4");
		process.env.HC_TERMINAL_ID = "treviewer";
		api("review.submit", {
			...session,
			result: next.number,
			digest: corrected.digest,
			verdict: "pass",
			evidence: `Observed total ${total}.`,
		});
		process.env.HC_TERMINAL_ID = "toperator";
		acceptance({ eligible: true, review: "passed", reason: null });
		expect(
			api("objective.complete", { ...session, review: next.number }),
		).toMatchObject({ status: "done" });
		acceptance({ eligible: false, review: "passed", integrated: false });
		git(
			f.root,
			"merge",
			"--ff-only",
			git(workspace, "rev-parse", "HEAD").trim(),
		);
		acceptance({ eligible: false, integrated: true });
		expect(api("review.list", session)).toMatchObject([
			{ result: next.number, verdict: "pass" },
			{
				result: first.number,
				verdict: "changes",
				response: "Confirmed the expected total.",
			},
		]);
	} finally {
		if (oldTerminal === undefined) delete process.env.HC_TERMINAL_ID;
		else process.env.HC_TERMINAL_ID = oldTerminal;
		f.close();
	}
});

test("failed combined QA keeps the initiative open until a targeted correction passes on main", async () => {
	const f = fixture();
	try {
		const api = f.connect();
		const id = "target-qa";
		const setup = { instructions: "", checks: [] };
		writeFileSync(
			join(f.root, "package.json"),
			JSON.stringify({
				scripts: { test: "exit 1" },
				dependencies: { "fixture-only": "1.0.0" },
			}),
		);
		git(f.root, "add", "package.json");
		git(f.root, "commit", "-qm", "Declare fixture dependencies");
		api("review.configure", {
			initiatives: false,
			allPullRequests: false,
			previous: api("review.policy"),
		});
		api("request.submit", {
			id,
			text: "The two contributions should total 4.",
		});
		api("request.route", {
			id,
			revision: 0,
			route: {
				kind: "initiative",
				proposal: "Two contributions.",
				rationale: "Integrate independently and verify the sum.",
				evidence: ["Both contributions can be developed on the same baseline."],
			},
		});
		api("initiative.propose", {
			id,
			request: id,
			requestRevision: 1,
			revision: 0,
			graph: {
				title: "Share total",
				coordinator: "Operator",
				target: "main",
				scenarios: [
					{
						criterion: "Total is four.",
						expected: "The combined total is 4.",
						command: 'test "$(( $(cat left) + $(cat right) ))" -eq 4',
						member: "right",
					},
				],
				members: [
					{
						key: "left",
						intent: "Provide left contribution.",
						acceptance: "A positive contribution.",
						check: 'test -f node_modules/fixture && test "$(cat left)" -gt 0',
					},
					{
						key: "right",
						intent: "Provide right contribution.",
						acceptance: "A positive contribution.",
						check: 'test "$(cat right)" -gt 0',
					},
				],
			},
		});
		expect(api("initiative.get", { id })).toMatchObject({
			qaPlan: { projectChecks: [] },
		});
		api("project.configure", { practices: setup, storage: "local" });
		const approved = api("initiative.approve", {
			id,
			revision: 1,
			evidence: "Approved independent work.",
		}) as {
			revisions: { assignments: { key: string; objective: string }[] }[];
		};
		const assignments = approved.revisions[0].assignments.map(
			({ key, objective }) => {
				const { workspace } = api("objective.start", { id: objective }) as {
					workspace: string;
				};
				writeFileSync(join(workspace, key), "1\n");
				git(workspace, "add", key);
				git(workspace, "commit", "-qm", `Write ${key}`);
				const result = api("objective.finish", {
					id: objective,
					body: `Wrote ${key}.`,
					deliverables: ["report"],
					checks: [`test "$(cat ${key})" -gt 0`],
				}) as { head: string };
				return { key, objective, workspace, head: result.head };
			},
		);
		expect(() => api("initiative.qa", { id, revision: 1 })).toThrow(
			"not integrated",
		);
		for (const assignment of assignments)
			git(f.root, "merge", "--no-edit", assignment.head);
		const brokenPrep = "echo 'fixture dependency unavailable' >&2; exit 42";
		const prepare =
			"test ! -e node_modules/fixture && mkdir -p node_modules && touch node_modules/fixture";
		api("project.configure", {
			practices: { ...setup, checks: [brokenPrep] },
			previous: setup,
			storage: "local",
		});
		const authorize = () => {
			const { qaPlan } = api("initiative.get", { id }) as {
				qaPlan: { commands: string[] };
			};
			api("initiative.qaAuthorize", {
				id,
				revision: 1,
				commands: qaPlan.commands,
			});
		};
		authorize();
		const worktreePaths = () =>
			git(f.root, "worktree", "list", "--porcelain")
				.split("\n")
				.filter((line) => line.startsWith("worktree "));
		const worktrees = worktreePaths();
		const unavailable = api("initiative.qa", { id, revision: 1 }) as {
			history: { number: number }[];
		};
		expect(unavailable).toMatchObject({
			closed: false,
			reason: expect.stringContaining("fixture dependency unavailable"),
			history: [
				{
					passed: false,
					checks: [
						{
							command: brokenPrep,
							passed: false,
							output: expect.stringContaining("exit 42"),
						},
						...Array.from({ length: 3 }, () =>
							expect.objectContaining({ passed: false, blockedBy: brokenPrep }),
						),
					],
					acceptance: expect.arrayContaining([
						expect.objectContaining({
							member: "left",
							passed: false,
							blockedBy: brokenPrep,
						}),
					]),
				},
			],
		});
		expect(worktreePaths()).toEqual(worktrees);
		expect(() =>
			api("initiative.correct", {
				id,
				member: "left",
				attempt: unavailable.history[0].number,
				correction: "Change the contribution",
			}),
		).toThrow("Resolve the configured project check failure");
		api("project.configure", {
			practices: {
				...setup,
				checks: [prepare, 'test "$(( $(cat left) + $(cat right) ))" -eq 4'],
			},
			previous: { ...setup, checks: [brokenPrep] },
			storage: "local",
		});
		expect(() => api("initiative.qa", { id, revision: 1 })).toThrow(
			"Approve the exact target QA commands",
		);
		const plan = (
			api("initiative.get", { id }) as { qaPlan: { commands: string[] } }
		).qaPlan;
		expect(() =>
			api("initiative.qaAuthorize", { id, revision: 1, commands: ["true"] }),
		).toThrow("changed");
		expect(() =>
			api("initiative.qaAuthorize", {
				id,
				revision: 0,
				commands: plan.commands,
			}),
		).toThrow("exact graph revision");
		api("initiative.qaAuthorize", { id, revision: 1, commands: plan.commands });
		const combined = git(f.root, "rev-parse", "HEAD").trim();
		const failed = api("initiative.qa", { id, revision: 1 }) as {
			closed: boolean;
			history: { number: number }[];
		};
		expect(failed).toMatchObject({
			closed: false,
			history: [
				{
					target: "main",
					commitHash: combined,
					passed: false,
					acceptance: expect.arrayContaining([
						expect.objectContaining({ member: "left", passed: true }),
						expect.objectContaining({
							criterion: "Total is four.",
							passed: false,
						}),
					]),
				},
				{ passed: false },
			],
		});
		expect(f.overview().plans[0].verification).toBe("failed");
		const left = assignments.find(({ key }) => key === "left");
		const right = assignments.find(({ key }) => key === "right");
		if (!left || !right) throw Error("Missing QA roles.");
		api("initiative.correct", {
			id,
			member: "right",
			attempt: failed.history[0].number,
			correction: "Increase right to three so total is four.",
		});
		expect(api("objective.get", { id: left.objective })).toMatchObject({
			status: "ready",
			followUp: null,
		});
		const correction = api("objective.get", { id: right.objective }) as {
			followUp: { review: number };
		};
		mockTerminals(f.root);
		expect(
			await cli(f.root, "review.resume", { id: right.objective }),
		).toMatchObject({ dispatch: "sent" });
		api("objective.plan", {
			id: right.objective,
			playbook: "bug-fix",
			followUpOf: correction.followUp.review,
			steps: [{ id: "fix", title: "Correct contribution" }],
		});
		api("step.start", { id: right.objective, step: "fix" });
		writeFileSync(join(right.workspace, "right"), "3\n");
		git(right.workspace, "commit", "-qam", "Correct right contribution");
		api("step.done", {
			id: right.objective,
			step: "fix",
			evidence: "Right contribution is three.",
		});
		const corrected = api("objective.finish", {
			id: right.objective,
			body: "Corrected right contribution.",
			deliverables: ["report"],
		}) as { head: string };
		git(f.root, "merge", "--no-edit", corrected.head);
		expect(api("initiative.qaStatus", { id })).toMatchObject({ closed: false });
		const commit = git(f.root, "rev-parse", "HEAD").trim();
		expect(api("initiative.qa", { id, revision: 1 })).toMatchObject({
			closed: true,
			history: [
				{ target: "main", commitHash: commit, passed: true },
				{ commitHash: combined, passed: false },
				{ commitHash: combined, passed: false },
			],
		});
		expect(f.overview().plans[0].verification).toBe("verified");
		expect(worktreePaths()).toEqual(worktrees);
		const hold = api("decision.ask", {
			id: left.objective,
			text: "Confirm the total?",
			evidence: "A new approval is required.",
		}) as { ref: string; revision: number };
		expect(api("initiative.qaStatus", { id })).toMatchObject({
			closed: false,
			reason: expect.stringContaining("waiting for a human decision"),
		});
		expect(() => api("initiative.qa", { id, revision: 1 })).toThrow(
			"waiting for a human decision",
		);
		api("inbox.resolve", { ...hold, answer: "Confirmed.", custom: true });
		expect(api("initiative.qaStatus", { id })).toMatchObject({ closed: true });
		const current = api("project.inspect") as {
			practices: { checks: string[] };
		};
		api("project.configure", {
			previous: current.practices,
			practices: { ...setup, checks: ["false"] },
			storage: "local",
		});
		expect(api("initiative.qaStatus", { id })).toMatchObject({ closed: false });
		api("project.configure", {
			previous: { ...setup, checks: ["false"] },
			practices: current.practices,
			storage: "local",
		});
		expect(api("initiative.qaStatus", { id })).toMatchObject({ closed: true });
		git(f.root, "commit", "--allow-empty", "-qm", "Advance target");
		expect(f.overview().plans[0].verification).toBeNull();
		expect(api("initiative.qaStatus", { id })).toMatchObject({ closed: false });
	} finally {
		f.close();
	}
}, 15000);
