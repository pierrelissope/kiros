import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { Kiros } from "../src/core";
import { git } from "../src/project";
import { serveWeb } from "../src/web";
import { isolateBrowserTest } from "./fixtures/isolated-path";

isolateBrowserTest(import.meta.path);
const dir = mkdtempSync(join(tmpdir(), "kiros-qa-progress-"));
const root = join(dir, "project");
mkdirSync(root);
process.env.KIROS_HOME = join(dir, "catalog");
git(root, "init", "-q", "-b", "main");
git(
	root,
	"-c",
	"user.name=Tester",
	"-c",
	"user.email=test@localhost",
	"commit",
	"--allow-empty",
	"-qm",
	"Baseline",
);
const core = new Kiros(root);
const { address, server } = serveWeb(core);
const browser = await chromium.launch();
const id = "release";
const api = (method: string, params = {}) =>
	core.call({ method, params: { id, ...params } });
const done = join(dir, "release");
let run: ReturnType<typeof Bun.spawn> | undefined;
try {
	core.call({
		method: "project.configure",
		params: { storage: "local", practices: { instructions: "", checks: [] } },
	});
	api("review.configure", {
		previous: api("review.policy"),
		initiatives: false,
		allPullRequests: false,
	});
	api("request.submit", { text: "Check release notes" });
	api("request.route", {
		revision: 0,
		route: {
			kind: "initiative",
			proposal: "Verify chapters",
			rationale: "Separate chapters",
			evidence: ["Independent edits"],
		},
	});
	const graph = {
		title: "Publish release notes",
		target: "main",
		coordinator: "Editor",
		members: Array.from({ length: 7 }, (_, i) => ({
			key: `part${i}`,
			intent: `Check chapter ${i}`,
			acceptance: "Chapter verified",
			check: `echo chapter ${i}`,
		})),
		scenarios: Array.from({ length: 4 }, (_, i) => ({
			criterion: `Release ${i}`,
			expected: "Ready",
			command: i
				? `echo release ${i}`
				: `for n in $(seq 1 200); do test -f '${done}' && exit 0; sleep 0.1; done; exit 1`,
		})),
	};
	api("initiative.propose", {
		request: id,
		requestRevision: 1,
		revision: 0,
		graph: { ...graph, title: "Release draft" },
	});
	api("initiative.propose", {
		request: id,
		requestRevision: 1,
		revision: 1,
		graph,
	});
	const revision = 2;
	const approved = api("initiative.approve", {
		revision,
		evidence: "Approved",
	}) as { revisions: { assignments: { objective: string }[] }[] };
	for (const { objective } of approved.revisions[0].assignments) {
		api("objective.start", { id: objective });
		const result = api("objective.finish", {
			id: objective,
			body: "Chapter verified",
			deliverables: ["report"],
		}) as { number: number };
		api("objective.complete", { id: objective, review: result.number });
	}
	const page = await browser.newPage();
	page.setDefaultTimeout(7500);
	await page.goto(new URL("#all", address).href);
	const row = page.locator("#rows a.queueRow").filter({ hasText: graph.title });
	await row.getByText(/Authorize final QA/).waitFor();
	const { qaPlan } = api("initiative.get") as {
		qaPlan: { commands: string[] };
	};
	assert.equal(qaPlan.commands.length, 11);
	api("initiative.qaAuthorize", { revision, commands: qaPlan.commands });
	assert.equal(core.overview().plans[0].qaProgress?.state, "ready");
	run = Bun.spawn([process.execPath, resolve("src/cli.ts"), "api"], {
		cwd: root,
		stdin: new Blob([
			JSON.stringify({
				method: "initiative.qa",
				params: { id, revision, automatic: true },
			}),
		]),
		stderr: "inherit",
		stdout: "ignore",
	});
	await row
		.getByText(
			/Final QA running.*Coordinator checking 11 commands.*No action needed/,
		)
		.waitFor();
	assert.deepEqual(
		(api("initiative.qaStatus") as { history: unknown[] }).history,
		[],
	);
	assert.throws(() => api("initiative.qa", { revision }), /already running/);
	await row.click();
	await page
		.locator(".plan-qa")
		.getByText(/Final QA running/)
		.waitFor();
	assert.equal(
		await page.locator('[data-initiative-action="initiative.qa"]').count(),
		0,
	);
	if (process.argv[2])
		await page.screenshot({ path: join(process.argv[2], "qa.png") });
	writeFileSync(done, "");
	assert.equal(await run.exited, 0);
	await page.reload();
	await page.getByText("Verified on target", { exact: true }).waitFor();
	assert.equal(
		(api("initiative.qaStatus") as { history: unknown[] }).history.length,
		1,
	);
} finally {
	writeFileSync(done, "");
	await run?.exited;
	await browser.close();
	server.stop(true);
	core.close();
	rmSync(dir, { recursive: true, force: true });
}
