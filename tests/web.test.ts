import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Kiros } from "../src/core";
import { git } from "../src/project";
import { serveWeb, webPort } from "../src/web";

function webProject() {
	const temp = mkdtempSync(join(tmpdir(), "kiros-web-"));
	const root = join(temp, "project");
	const previousCatalog = process.env.KIROS_HOME;
	process.env.KIROS_HOME = join(temp, "catalog");
	mkdirSync(root);
	git(root, "init", "-q");
	git(root, "config", "user.name", "Operator");
	git(root, "config", "user.email", "operator@localhost");
	git(root, "commit", "--allow-empty", "-qm", "Initial commit");
	const core = new Kiros(root);
	const { server, address } = serveWeb(core);
	const origin = new URL(address).origin;
	function post(call: unknown, headers: HeadersInit = {}) {
		return fetch(new URL("api", address), {
			method: "POST",
			headers: {
				Origin: origin,
				"Content-Type": "application/json",
				...headers,
			},
			body: JSON.stringify(call),
		});
	}
	async function api(method: string, params = {}) {
		const response = await post({ method, params });
		const data = await response.json();
		if (!response.ok) throw Error(data.error);
		return data;
	}
	async function close() {
		await server.stop(true);
		core.close();
		if (previousCatalog === undefined) delete process.env.KIROS_HOME;
		else process.env.KIROS_HOME = previousCatalog;
		rmSync(temp, { recursive: true, force: true });
	}
	return { root, core, address, post, api, close };
}

test("the project web client reads the queue and resolves a scoped Kiros decision", async () => {
	const { core, address, post, api, close } = webProject();
	try {
		const page = await fetch(address);
		expect(page.status).toBe(200);
		expect(await page.text()).toContain("<!doctype html>");
		expect(page.headers.get("content-security-policy")).toContain(
			"frame-ancestors 'none'",
		);
		const font = await fetch(new URL("inter.woff2", address));
		expect(font.status).toBe(200);
		expect(
			Buffer.from(await font.arrayBuffer())
				.subarray(0, 4)
				.toString(),
		).toBe("wOF2");
		expect((await fetch(new URL("api", address))).status).toBe(405);
		expect(
			(
				await post(
					{ method: "objective.add", params: { intent: "unwanted" } },
					{ Origin: "https://example.org" },
				)
			).status,
		).toBe(403);
		expect(
			(
				await post(
					{
						method: "project.privatePractice.add",
						params: { text: "Rejected cross-origin write." },
					},
					{ Origin: "https://example.org" },
				)
			).status,
		).toBe(403);
		expect(
			(await post({ method: "web.overview" }, { Origin: "" })).status,
		).toBe(403);
		expect(
			(
				await post(
					{ method: "web.overview" },
					{ "Sec-Fetch-Site": "cross-site" },
				)
			).status,
		).toBe(403);
		expect(
			(await post({ method: "web.overview" }, { "Content-Type": "text/plain" }))
				.status,
		).toBe(415);
		expect(
			(await fetch(address, { headers: { Host: "example.org" } })).status,
		).toBe(403);
		expect(
			(await post({ method: "project.configure", params: {} })).status,
		).toBe(400);
		expect(
			(await post({ method: "web.overview", params: { scope: "all" } })).status,
		).toBe(400);
		expect(await api("web.overview")).toEqual({
			project: "project",
			requests: [],
			plans: [],
			items: [],
			objectives: [],
		});
		core.call({
			method: "project.configure",
			params: {
				practices: { instructions: "Use tests", checks: [] },
				storage: "local",
			},
		});
		const id = "exports";
		await api("objective.add", { id, intent: "Repair exports" });
		core.call({ method: "objective.start", params: { id } });
		core.call({
			method: "objective.plan",
			params: {
				id,
				title: "Repair exports",
				playbook: "fix",
				steps: [
					{ id: "format", title: "Decide the format" },
					{ id: "tests", title: "Verify imports" },
				],
			},
		});
		core.call({ method: "step.start", params: { id, step: "tests" } });
		const decision = core.call({
			method: "decision.ask",
			params: {
				id,
				category: "format",
				priority: "normal",
				text: "Keep the header?",
				evidence: "Imports expect column names",
				blocks: ["format"],
				options: ["Yes", "No"],
			},
		}) as { ref: string };
		const overview = await api("web.overview");
		expect(overview.objectives[0]).toMatchObject({
			id,
			ownerRuntime: null,
			steps: [
				{ title: "Decide the format", state: "blocked" },
				{ title: "Verify imports", state: "running" },
			],
		});
		expect(overview.items[0].ref).toBe(decision.ref);
		const context = await api("objective.context", {
			id,
			text: "Older clients import CSV.",
		});
		expect(context.inbox[0]).toMatchObject({
			ref: decision.ref,
			answer: null,
			status: "pending",
		});
		expect(context.plan.steps[0].state).toBe("blocked");
		const answer = "Keep the header for older clients only.";
		const receipt = await api("inbox.resolve", {
			ref: decision.ref,
			answer,
			custom: true,
			revision: 0,
		});
		expect(receipt.status).toBe("answered");
		expect(receipt.notification.state).toBe("no_owner");
		expect((await api("web.overview")).items).toEqual([]);
		const updated = await api("objective.get", { id });
		expect(updated.inbox[0]).toMatchObject({ ref: decision.ref, answer });
		expect(updated.plan.steps.map((s: { state: string }) => s.state)).toEqual([
			"ready",
			"running",
		]);

		core.call({ method: "step.start", params: { id, step: "format" } });
		for (const step of ["format", "tests"])
			core.call({
				method: "step.done",
				params: { id, step, evidence: "Verified" },
			});
		const body =
			"# Results\n\n- **Verified** export.\n- <aside>Literal markup</aside>.";
		core.call({
			method: "objective.finish",
			params: {
				id,
				body,
				deliverables: [
					{
						kind: "report",
						body: "[Guide](https://example.org/guide) · [Local](file:///report.md) · ![Figure](https://example.org/figure.png)",
					},
				],
			},
		});
		const review = await api("result.get", { id });
		expect(review.review).toBe(body);
		expect(review.reviewHtml).toContain("<strong>Verified</strong>");
		expect(review.reviewHtml).toContain(
			"&lt;aside&gt;Literal markup&lt;/aside&gt;",
		);
		const artifact = review.deliverables[0].bodyHtml;
		expect(artifact).toContain('href="https://example.org/guide"');
		expect(artifact).not.toContain("file:");
		expect(artifact).not.toContain("<img");
		expect(review.htmlPath).toBeUndefined();
		const html = '<!doctype html><h1>Export review</h1><img src="/api">';
		const saved = core.call({
			method: "objective.finish",
			params: { id, body, html },
		}) as { number: number };
		const rendered = await api("result.get", { id, number: saved.number });
		expect(rendered.html).toBeUndefined();
		expect(rendered.reviewHtml).toContain("<strong>Verified</strong>");
		const url = new URL(rendered.htmlPath, address);
		const full = await fetch(url);
		expect(full.status).toBe(200);
		expect(full.headers.get("content-security-policy")).toContain("sandbox");
		expect(full.headers.get("content-security-policy")).toContain(
			"connect-src 'none'",
		);
		expect(full.headers.get("content-security-policy")).toContain(
			"frame-ancestors 'self'",
		);
		expect(await full.text()).toBe(html);
		expect(full.headers.get("content-security-policy")).toContain(
			"script-src 'none'",
		);
		url.searchParams.set("mode", "reader");
		const interactive = await fetch(url);
		const policy = interactive.headers.get("content-security-policy") ?? "";
		const nonce = policy.match(/script-src 'nonce-([^']+)'/)?.[1];
		expect(nonce).toBeTruthy();
		expect(policy).toContain("connect-src 'none'");
		expect(policy).not.toContain("allow-same-origin");
		expect(await interactive.text()).toContain(`<script nonce="${nonce}">`);
		const again = await fetch(url);
		expect(again.headers.get("content-security-policy")).not.toContain(
			String(nonce),
		);
		await again.body?.cancel();
		url.searchParams.set("download", "1");
		const download = await fetch(url);
		expect(download.headers.get("content-disposition")).toBe(
			`attachment; filename="kiros-review-${saved.number}.html"`,
		);
		expect(await download.text()).toBe(html);
		expect(download.headers.get("content-security-policy")).toContain(
			"script-src 'none'",
		);
		url.searchParams.delete("mode");
		url.searchParams.set("number", String(review.number));
		expect((await fetch(url)).status).toBe(404);
		url.searchParams.set("number", String(saved.number));
		url.searchParams.set("objective", "another-objective");
		expect((await fetch(url)).status).toBe(404);
		expect(
			(await api("objective.complete", { id, review: saved.number })).status,
		).toBe("done");
		expect((await api("web.overview")).objectives[0].phase).toBe("done");

		const stoppedId = "stop-exports";
		await api("objective.add", { id: stoppedId, intent: "Export preview" });
		core.call({ method: "objective.start", params: { id: stoppedId } });
		expect(
			(await post({ method: "objective.delete", params: { id: stoppedId } }))
				.status,
		).toBe(400);
		expect(
			(
				await post(
					{ method: "objective.stop", params: { id: stoppedId } },
					{ Origin: "https://example.org" },
				)
			).status,
		).toBe(403);
		await api("objective.stop", { id: stoppedId });
		expect((await api("objective.get", { id: stoppedId })).phase).toBe(
			"stopped",
		);
		expect((await api("web.overview")).objectives).toContainEqual(
			expect.objectContaining({ id: stoppedId, status: "stopped" }),
		);
		await api("objective.delete", { id: stoppedId });
		expect(
			(await api("web.overview")).objectives.map(
				(row: { id: string }) => row.id,
			),
		).toEqual([id]);
	} finally {
		await close();
	}
});

test("the overview links the original ask to active work while a revised plan awaits approval", async () => {
	const { core, root, api, close } = webProject();
	try {
		const request = "orders";
		const id = "release";
		const text = "Let staff export orders.";
		await api("request.submit", { id: request, text });
		const route = {
			kind: "initiative",
			proposal: "Build an API and a report.",
			rationale: "Separate deliveries.",
			evidence: ["Existing order data."],
		};
		core.call({
			method: "request.route",
			params: { id: request, revision: 0, route },
		});
		expect(await api("request.get", { id: request })).toMatchObject({
			text,
			route,
		});

		const graph = {
			title: "Export orders",
			coordinator: "Operator",
			target: git(root, "branch", "--show-current").trim(),
			members: [
				{ key: "api", intent: "Read orders", acceptance: "Returns orders" },
				{
					key: "report",
					intent: "Create a report",
					acceptance: "Shows orders",
					waitsFor: [{ id: "api", when: "done" }],
				},
			],
		};
		const propose = (revision: number) =>
			api("initiative.propose", {
				id,
				request,
				requestRevision: 1,
				revision,
				graph,
			});
		const approve = (revision: number) =>
			core.call({
				method: "initiative.approve",
				params: { id, revision, evidence: "Approved for this release." },
			});
		await propose(0);
		approve(1);
		graph.members[1].intent = "Create a CSV";
		await propose(1);

		const { requests, plans, objectives } = await api("web.overview");
		expect(requests).toEqual([
			{
				id: request,
				text,
				route: { kind: "initiative" },
				objective: null,
				triage: null,
			},
		]);
		const [source, report] = objectives;
		expect(report.gate).toEqual({
			waitsFor: [{ id: source.id, when: "done" }],
			proofs: [],
		});
		expect(plans).toEqual([
			{
				id,
				request,
				title: graph.title,
				pending: true,
				verification: null,
				assignments: [
					{ key: "api", objective: source.id },
					{ key: "report", objective: report.id },
				],
				proposed: graph.members.map(({ key, intent, waitsFor = [] }) => ({
					key,
					intent,
					waitsFor,
				})),
				superseded: [],
			},
		]);

		approve(2);
		const revised = await api("web.overview");
		expect(revised.plans[0]).toMatchObject({
			pending: false,
			proposed: [],
			superseded: [report.id],
			assignments: [
				{ key: "api", objective: source.id },
				{ key: "report", objective: revised.objectives[2].id },
			],
		});
	} finally {
		await close();
	}
});

test("a saved PR HTML review shows the current merge decision and preserves the original notes", async () => {
	const root = mkdtempSync(join(tmpdir(), "kiros-web-risk-"));
	const previousCatalog = process.env.KIROS_HOME;
	process.env.KIROS_HOME = join(root, "catalog");
	git(root, "init", "-q");
	git(root, "config", "user.name", "Operator");
	git(root, "config", "user.email", "operator@localhost");
	git(root, "commit", "--allow-empty", "-qm", "Initial commit");
	const core = new Kiros(root);
	const { server, address } = serveWeb(core);
	const id = "release";
	try {
		core.call({
			method: "project.configure",
			params: { practices: { instructions: "", checks: [] }, storage: "local" },
		});
		const filepath = "<img src=x>.test.ts";
		const previous = core.call({ method: "project.riskPolicy" });
		core.call({
			method: "project.setRiskPolicy",
			params: {
				previous,
				policy: {
					mode: "observe",
					allowTestsAndRenames: true,
					humanReviewPaths: [],
				},
			},
		});
		core.call({
			method: "objective.add",
			params: { id, intent: "Update release notes", deliverables: ["pr"] },
		});
		const { workspace } = core.call({
			method: "objective.start",
			params: { id },
		}) as { workspace: string };
		writeFileSync(join(workspace, filepath), "Release notes\n");
		git(workspace, "add", "--", filepath);
		git(workspace, "commit", "-qm", "Update release notes");
		const { number } = core.call({
			method: "objective.finish",
			params: {
				id,
				body: "Release notes",
				mergeProof: {
					scopePaths: [filepath],
					outsideScope: [],
					unverified: [],
				},
				html: '<!doctype html><html lang="fr"><h1>Publier les notes</h1><p data-kiros-review-pr hidden><a>Ouvrir la PR</a></p><h2>Vérifications</h2><p data-kiros-review-evidence>Test ajouté.</p><dl><dt>Risque</dt><dd data-kiros-review-risk>Vérifier la date.</dd></dl></html>',
			},
		}) as { number: number };
		const result = core.call({
			method: "result.get",
			params: { id, number },
		}) as { risk: { disposition: string; reasons: string[] } };
		expect(result.risk.disposition).toBe("auto-merge-eligible");
		const url = new URL(`review?objective=${id}&number=${number}`, address);
		const page = await fetch(url);
		expect(page.status).toBe(200);
		const rendered = await page.text();
		expect(rendered).toContain(
			"<dt>Risque</dt><dd data-kiros-review-risk><p><strong>Éligible à la fusion automatique</strong> (mode observation)</p>",
		);
		for (const reason of result.risk.reasons)
			expect(rendered).toContain(`<li>${Bun.escapeHTML(reason)}</li>`);
		expect(rendered).toContain("&lt;img src=x&gt;.test.ts");
		expect(rendered).not.toContain("<img");
		expect(rendered).toContain("Vérifier la date.");
		expect(rendered).toContain("data-kiros-review-pr hidden");
		url.searchParams.set("download", "1");
		expect(await (await fetch(url)).text()).toBe(rendered);
		core.call({
			method: "project.setRiskPolicy",
			params: {
				previous: core.call({ method: "project.riskPolicy" }),
				policy: {
					mode: "automatic",
					allowTestsAndRenames: true,
					humanReviewPaths: [filepath],
				},
			},
		});
		const blocked = await (await fetch(url)).text();
		expect(blocked).toContain("Revue humaine requise");
		expect(blocked).toContain("&lt;img src=x&gt;.test.ts");
		expect(blocked).toContain("Vérifier la date.");
		expect(blocked).not.toContain("Niveau");
	} finally {
		await server.stop(true);
		core.close();
		if (previousCatalog === undefined) delete process.env.KIROS_HOME;
		else process.env.KIROS_HOME = previousCatalog;
		rmSync(root, { force: true, recursive: true });
	}
});

test("web accepts a system-selected port or an explicit local port", () => {
	expect(webPort([])).toBe(4242);
	expect(webPort(["--port", "0"])).toBe(0);
	expect(webPort(["--port", "8080"])).toBe(8080);
	for (const args of [
		["--port", "-2"],
		["--port", "65000px"],
		["3000"],
		["--port", "65536"],
		["--port"],
	])
		expect(() => webPort(args)).toThrow("Usage");
});

test("PR observations appear on the queue and the published review without changing the objective lifecycle", async () => {
	const root = mkdtempSync(join(tmpdir(), "kiros-web-pr-"));
	const previousCatalog = process.env.KIROS_HOME;
	const previousPath = process.env.PATH;
	process.env.KIROS_HOME = join(root, "catalog");
	process.env.PATH = `${root}:${previousPath}`;
	writeFileSync(
		join(root, "gh"),
		`#!/bin/sh
[ "$1 $2" = "pr view" ] || exit 1
printf '%s\n' "$3" >> "$(dirname "$0")/gh-calls"
case "$3" in
  */pull/1) printf '%s\n' '{"state":"MERGED","mergedAt":"2026-03-01T10:00:00Z"}';;
  */pull/2) printf '%s\n' '{"state":"OPEN","mergeStateStatus":"BLOCKED","reviewDecision":"REVIEW_REQUIRED","statusCheckRollup":[]}';;
  */pull/3) printf '%s\n' '{"state":"CLOSED"}';;
  *) exit 1;;
esac
`,
		{ mode: 0o700 },
	);
	git(root, "init", "-q");
	git(root, "config", "user.name", "Operator");
	git(root, "config", "user.email", "operator@localhost");
	git(root, "add", "gh");
	git(root, "commit", "-qm", "Initial commit");
	const core = new Kiros(root);
	const db = new Database(join(core.state, "core.sqlite3"));
	const { server, address } = serveWeb(core);
	const call = (method: string, params = {}) => core.call({ method, params });
	async function api(method: string, params = {}) {
		const response = await fetch(new URL("api", address), {
			method: "POST",
			headers: {
				Origin: new URL(address).origin,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ method, params }),
		});
		expect(response.status).toBe(200);
		return response.json();
	}
	const url = (number: number) =>
		`https://github.com/example/project/pull/${number}`;
	function save(id: string, deliverables: string[], publishedNumber?: number) {
		const { number } = call("objective.finish", {
			id,
			body: `Review ${id} ${publishedNumber ?? ""}`,
			deliverables,
		}) as { number: number };
		if (publishedNumber)
			db.query(
				"UPDATE results SET data=json_set(data,'$.url',?) WHERE number=?",
			).run(url(publishedNumber), number);
		return number;
	}
	try {
		call("project.configure", {
			storage: "local",
			practices: { instructions: "", checks: [] },
		});
		for (const [id, kind, published] of [
			["report", "report", undefined],
			["merged", "pr", 1],
			["open", "pr", 2],
			["closed", "pr", 3],
			["unknown", "pr", 4],
		] as const) {
			call("objective.add", { id, intent: id, deliverables: [kind] });
			call("objective.start", { id });
			const review = save(id, [kind], published);
			call("objective.complete", { id, review });
		}
		call("objective.add", {
			id: "planned",
			intent: "Plan",
			deliverables: ["pr"],
		});
		call("objective.add", {
			id: "versions",
			intent: "Versions",
			deliverables: ["pr"],
		});
		call("objective.start", { id: "versions" });
		const oldReview = save("versions", ["pr"], 1);
		const latestReview = save("versions", ["pr"]);
		call("objective.complete", { id: "versions", review: latestReview });

		expect(await api("objective.get", { id: "planned" })).toMatchObject({
			pullRequest: { state: "unpublished", review: null },
		});
		let rows: Record<
			string,
			{ status: string; phase: string; pullRequest: unknown }
		> = {};
		for (let attempt = 0; attempt < 40; attempt++) {
			const { objectives } = await api("web.overview");
			rows = Object.fromEntries(
				objectives.map((row: { id: string }) => [row.id, row]),
			);
			if (
				["open", "merged", "closed"].every(
					(id) => (rows[id]?.pullRequest as { checkedAt?: string })?.checkedAt,
				)
			)
				break;
			await Bun.sleep(25);
		}
		expect(rows.report.pullRequest).toBeNull();
		expect(rows.merged).toMatchObject({
			status: "done",
			phase: "done",
			pullRequest: {
				state: "merged",
				mergedAt: "2026-03-01T10:00:00Z",
				url: url(1),
				stale: false,
			},
		});
		const child = {
			id: "child",
			intent: "Wait for PR",
			waitsFor: [{ id: "merged", when: "merged" }],
		};
		expect(await api("objective.add", child)).toMatchObject({
			gate: { open: true },
		});
		expect((await api("web.overview")).objectives.at(-1)).toMatchObject({
			id: child.id,
			gate: { waitsFor: child.waitsFor, proofs: child.waitsFor },
		});
		expect(
			await api("objective.dependencies", {
				id: "child",
				previous: child.waitsFor,
				waitsFor: [{ id: "open", when: "merged" }],
			}),
		).toMatchObject({ open: false });
		expect(() =>
			call("objective.dependencies", {
				id: "child",
				previous: child.waitsFor,
				waitsFor: [],
			}),
		).toThrow("changed");
		const hold = await api("web.waitForInput", {
			id: "child",
			key: "hold",
			text: "Which dataset?",
		});
		expect(hold).toMatchObject({ kind: "decision", status: "pending" });
		expect(call("objective.gate", { id: "child" })).toMatchObject({
			open: false,
		});
		expect(rows.open).toMatchObject({
			status: "done",
			pullRequest: { state: "open", reason: "review", url: url(2) },
		});
		expect(rows.closed.pullRequest).toMatchObject({
			state: "closed",
			reason: null,
		});
		expect(rows.unknown.pullRequest).toMatchObject({
			state: "unknown",
			checkedAt: null,
		});
		expect(rows.versions.pullRequest).toEqual({
			state: "unpublished",
			review: latestReview,
		});
		expect(
			await api("result.get", { id: "versions", number: oldReview }),
		).toMatchObject({
			url: url(1),
			pullRequest: { state: "merged", review: oldReview },
		});
		expect(await api("objective.get", { id: "versions" })).toMatchObject({
			results: [
				{ number: oldReview, pullRequest: { state: "merged" } },
				{ number: latestReview, pullRequest: { state: "unpublished" } },
			],
		});
		const second = new Kiros(root);
		try {
			expect(
				second.call({ method: "objective.get", params: { id: "merged" } }),
			).toMatchObject({
				pullRequest: { state: "merged", checkedAt: expect.any(String) },
			});
		} finally {
			second.close();
		}
		db.query(
			"UPDATE pull_request_observations SET checkedAt=? WHERE url=?",
		).run(Date.now() - 600_000, url(2));
		expect(await api("objective.get", { id: "open" })).toMatchObject({
			pullRequest: { state: "open", stale: true, reason: "review" },
		});
		expect(
			readFileSync(join(root, "gh-calls"), "utf8")
				.trim()
				.split("\n")
				.filter((line) => line === url(1)),
		).toEqual([url(1)]);
	} finally {
		await server.stop(true);
		db.close();
		core.close();
		if (previousCatalog === undefined) delete process.env.KIROS_HOME;
		else process.env.KIROS_HOME = previousCatalog;
		if (previousPath === undefined) delete process.env.PATH;
		else process.env.PATH = previousPath;
		rmSync(root, { recursive: true, force: true });
	}
});

test("the project web client edits rules and Markdown within project memory", async () => {
	const root = mkdtempSync(join(tmpdir(), "kiros-web-memory-"));
	const previousCatalog = process.env.KIROS_HOME;
	process.env.KIROS_HOME = join(root, "catalog");
	git(root, "init", "-q");
	const core = new Kiros(root);
	const { server, address } = serveWeb(core);
	async function api(method: string, params = {}) {
		const response = await fetch(new URL("api", address), {
			method: "POST",
			headers: {
				Origin: new URL(address).origin,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ method, params }),
		});
		const data = await response.json();
		if (!response.ok) throw Error(data.error);
		return data;
	}
	try {
		const practices = {
			checks: ["bun test"],
			instructions: "Review changes",
			guidance: ["Read README"],
		};
		core.call({
			method: "project.configure",
			params: { practices, storage: "local" },
		});
		expect(await api("web.projectRules")).toEqual({
			storage: "local",
			capacity: { total: 3, review: 1 },
			independentReview: { initiatives: true, allPullRequests: false },
			instructions: practices.instructions,
			guides: ["README.md"],
			privateGuidance: [],
			privatePractices: [],
			riskPolicy: {
				allowTestsAndRenames: false,
				mode: "observe",
				humanReviewPaths: [],
			},
		});
		const riskPolicy = {
			allowTestsAndRenames: true,
			mode: "observe",
			humanReviewPaths: [],
		};
		const previousPolicy = (await api("web.projectRules")).riskPolicy;
		expect(
			await api("project.setRiskPolicy", {
				previous: previousPolicy,
				policy: riskPolicy,
			}),
		).toEqual(riskPolicy);
		await expect(
			api("project.setRiskPolicy", {
				previous: previousPolicy,
				policy: { ...riskPolicy, mode: "automatic" },
			}),
		).rejects.toThrow("Merge rules changed");
		await expect(
			api("project.setRiskPolicy", {
				previous: riskPolicy,
				policy: { ...riskPolicy, allowTestsAndRenames: 1 },
			}),
		).rejects.toThrow("allowTestsAndRenames");
		const id = "practices";
		core.call({
			method: "objective.add",
			params: { id, intent: "Review practices" },
		});
		const privatePractice = "Check <empty> inputs.";
		for (const [text, answer] of [
			[privatePractice, "private"],
			["Reuse fixtures.", "project"],
			["Use another runner.", "decline"],
			["Investigate CI.", null],
		] as const) {
			const { ref, revision } = core.call({
				method: "improvement.propose",
				params: { id, text },
			}) as { ref: string; revision: number };
			if (answer) await api("inbox.resolve", { ref, revision, answer });
		}
		expect(await api("web.projectRules")).toEqual({
			storage: "local",
			instructions: practices.instructions,
			capacity: { total: 3, review: 1 },
			independentReview: { initiatives: true, allPullRequests: false },
			guides: ["README.md"],
			privateGuidance: [privatePractice],
			privatePractices: [
				{ id: expect.any(Number), text: privatePractice, revision: 1 },
			],
			riskPolicy,
		});
		const revised = "Use Conventional Commits.";
		await api("web.saveProjectInstructions", {
			instructions: revised,
			previous: practices.instructions,
		});
		expect(core.call({ method: "project.inspect" })).toMatchObject({
			storage: "local",
			practices: {
				...practices,
				instructions: revised,
				guidance: [...practices.guidance, "Reuse fixtures."],
			},
			privateGuidance: [privatePractice],
		});
		await expect(
			api("web.saveProjectInstructions", {
				instructions: "",
				previous: practices.instructions,
			}),
		).rejects.toThrow("changed");

		const added = await api("project.privatePractice.add", {
			text: "Use a temporary checkout.",
		});
		const update = { id: added.id, revision: added.revision };
		const edited = await api("project.privatePractice.update", {
			...update,
			text: "Use a fresh checkout.",
		});
		await expect(
			api("project.privatePractice.delete", update),
		).rejects.toThrow();
		expect((await api("web.projectRules")).privateGuidance).toEqual([
			privatePractice,
			edited.text,
		]);
		expect(
			await api("project.privatePractice.delete", {
				id: edited.id,
				revision: edited.revision,
			}),
		).toEqual({ deleted: true });
		expect((await api("web.projectRules")).privateGuidance).toEqual([
			privatePractice,
		]);

		const path = `guides/${"a".repeat(240)}.md`;
		const body = "\n# Testing\n\n    bun test\n";
		await api("web.saveProjectGuide", { path, body, revision: null });
		const guide = await api("web.readProjectGuide", { path });
		expect(guide.body).toBe(body);
		await api("web.saveProjectGuide", {
			path,
			body: `${body}\nRun before shipping.\n`,
			revision: guide.revision,
		});
		await expect(
			api("web.saveProjectGuide", { path, body, revision: guide.revision }),
		).rejects.toThrow("changed");
		expect((await api("web.projectRules")).guides).toEqual([path, "README.md"]);

		const outside = join(root, "outside.md");
		writeFileSync(outside, "Outside memory");
		symlinkSync(outside, join(root, ".kiros", "outside.md"));
		for (const badPath of [
			"../outside.md",
			"/outside.md",
			"outside.md",
			"factory.json",
		]) {
			await expect(
				api("web.readProjectGuide", { path: badPath }),
			).rejects.toThrow();
			await expect(
				api("web.saveProjectGuide", {
					path: badPath,
					body: "",
					revision: null,
				}),
			).rejects.toThrow();
		}
		expect(readFileSync(outside, "utf8")).toBe("Outside memory");
		expect((await api("web.projectRules")).guides).not.toContain("outside.md");
	} finally {
		await server.stop(true);
		core.close();
		if (previousCatalog === undefined) delete process.env.KIROS_HOME;
		else process.env.KIROS_HOME = previousCatalog;
		rmSync(root, { force: true, recursive: true });
	}
});
