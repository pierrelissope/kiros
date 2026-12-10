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

test("the project web client reads the queue and resolves a scoped Kiros decision", async () => {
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
		url.searchParams.set("download", "1");
		const download = await fetch(url);
		expect(download.headers.get("content-disposition")).toBe(
			`attachment; filename="kiros-review-${saved.number}.html"`,
		);
		expect(await download.text()).toBe(html);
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
		await server.stop(true);
		core.close();
		if (previousCatalog === undefined) delete process.env.KIROS_HOME;
		else process.env.KIROS_HOME = previousCatalog;
		rmSync(temp, { recursive: true, force: true });
	}
});

test("web accepts a system-selected port or an explicit local port", () => {
	expect(webPort([])).toBe(0);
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
			instructions: practices.instructions,
			guides: ["README.md"],
			privateGuidance: [],
			privatePractices: [],
			riskPolicy: { mergeBelow: null, lowRiskPaths: [] },
		});
		const riskPolicy = { mergeBelow: 2, lowRiskPaths: ["docs/release.md"] };
		core.call({
			method: "project.setRiskPolicy",
			params: {
				previous: { mergeBelow: null, lowRiskPaths: [] },
				policy: riskPolicy,
			},
		});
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
