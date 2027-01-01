import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { Kiros } from "../src/core";
import { git } from "../src/project";
import { serveWeb } from "../src/web";
import { isolateBrowserTest } from "./fixtures/isolated-path";

isolateBrowserTest(import.meta.path);

const evidence = process.argv[2] ? resolve(process.argv[2]) : null;
if (evidence) mkdirSync(evidence, { recursive: true });

const temp = mkdtempSync(join(tmpdir(), "kiros-objective-home-"));
process.env.KIROS_HOME = join(temp, "catalog");
const root = join(temp, "demo-factory");
mkdirSync(root);
git(root, "init", "-q");
git(root, "config", "user.name", "Operator");
git(root, "config", "user.email", "operator@localhost");
git(root, "commit", "--allow-empty", "-qm", "Initial commit");
const core = new Kiros(root);
const { address, server } = serveWeb(core);
const browser = await chromium.launch();
const call = (method: string, params = {}) => core.call({ method, params });

try {
	call("project.configure", {
		storage: "local",
		practices: { instructions: "", checks: [] },
	});
	const page = await browser.newPage({
		viewport: { width: 1440, height: 980 },
	});
	await page.goto(address);
	const main = page.getByRole("main");
	const title = main.getByRole("heading", { name: "Objectives", exact: true });
	await title.waitFor();
	await main.getByText("Choose New objective to get started.").waitFor();
	assert.equal(
		await page.locator('#nav a[href="#home"],#nav a[href="#requests"]').count(),
		0,
	);
	const checkSidebar = async () => {
		const controls = page.locator("#rail > button, #nav > a");
		const boxes = await controls.evaluateAll((links) =>
			links.map((link) => link.getBoundingClientRect()),
		);
		assert.ok(boxes.length >= 3);
		for (const [i, box] of boxes.slice(1).entries())
			assert.ok(
				box.top > boxes[i].bottom,
				"Sidebar buttons need a visible gap",
			);
	};
	await checkSidebar();

	const add = (id: string, intent: string, phase = "queued") => {
		call("objective.add", { id, intent });
		if (phase !== "queued") call("objective.start", { id });
	};
	const save = (id: string, body: string) =>
		(
			call("objective.finish", { id, body, deliverables: ["report"] }) as {
				number: number;
			}
		).number;
	const ask = (id: string, text: string, blocks?: string[]) =>
		call("decision.ask", {
			id,
			category: "product",
			priority: "normal",
			text,
			evidence: "The next release needs an explicit choice.",
			options: ["Keep it", "Change it"],
			blocks,
		}) as { ref: string };

	add("export-format", "Decide the format for scheduled exports", "active");
	call("objective.plan", {
		id: "export-format",
		playbook: "feature",
		steps: [
			{ id: "format", title: "Choose an export format" },
			{ id: "docs", title: "Document export options" },
		],
	});
	call("step.start", { id: "export-format", step: "docs" });
	const format = ask("export-format", "Keep CSV as the default format?", [
		"format",
	]);
	ask("export-format", "Include archived records in scheduled exports?", [
		"format",
	]);
	ask("export-format", "Publish the format change in the release notes?", [
		"format",
	]);
	add("audit-export", "Verify audit export timestamps", "active");
	call("objective.finish", {
		id: "audit-export",
		body: "Timestamp validation failed",
		deliverables: ["report"],
		checks: ["false"],
	});
	add("release", "Verify the release installer", "active");
	const first = save("release", "Initial installer evidence");
	const latest = save("release", "Revised installer evidence");
	add("search", "Speed up indexing for large workspaces", "active");
	call("objective.plan", {
		id: "search",
		playbook: "feature",
		steps: [
			{ id: "benchmark", title: "Compare indexing on the sample workspace" },
		],
	});
	call("step.start", { id: "search", step: "benchmark" });
	add("shortcuts", "Document keyboard shortcuts", "active");
	const accepted = save("shortcuts", "Verified shortcut documentation");
	call("objective.complete", { id: "shortcuts", review: accepted });
	add("translations", "Review French interface copy");
	add("audit", "Restore the audit log filters", "active");
	call("objective.context", {
		id: "audit",
		text: "The audit log fixture is ready.",
		notify: true,
	});
	call("improvement.propose", {
		id: "audit",
		text: "Keep one reusable synthetic audit fixture.",
		evidence: "The same setup is needed in each browser run.",
	});
	for (let index = 1; index <= 44; index++)
		add(`archive-${index}`, `Queued maintenance request ${index}`);
	for (let index = 1; index <= 30; index++)
		call("objective.context", {
			id: "audit",
			text: `Synthetic activity update ${index}`,
			notify: true,
		});
	await page.route("**/api", async (route) => {
		if (route.request().postDataJSON().method !== "web.overview")
			return route.continue();
		const response = await route.fetch();
		const json = await response.json();
		const release = json.objectives.find(
			(job: { id: string }) => job.id === "release",
		);
		release.pullRequest = { state: "merged", stale: false, review: latest };
		return route.fulfill({ response, json });
	});
	await page.reload();
	await page.evaluate(() => document.fonts.ready.then(() => undefined));
	await title.waitFor();
	const tabs = main.getByRole("navigation", { name: "Objective status" });
	const choose = async (name: string) => {
		const tab = tabs.getByRole("link", { name: new RegExp(`^${name}\\b`) });
		await tab.click();
		await tab.and(tabs.locator('[aria-current="page"]')).waitFor();
	};
	await main
		.getByRole("link", { name: /Document keyboard shortcuts.*Review accepted/ })
		.waitFor();
	assert.equal(
		await page.getByRole("link", { name: "Settings" }).isVisible(),
		false,
	);
	await choose("In progress");
	await main
		.getByRole("link", { name: /Decide the format.*Document export options/ })
		.waitFor();
	const search = main.getByRole("searchbox", { name: "Filter objectives" });
	await search.fill("scheduled exports");
	await choose("Needs you");
	assert.equal(await search.inputValue(), "scheduled exports");
	await main
		.getByRole("link", { name: /Keep CSV as the default format/ })
		.waitFor();
	assert.equal(await main.locator("#rows a").count(), 1);
	await search.clear();
	await main
		.getByRole("link", {
			name: /Verify audit export timestamps.*Verification failed/,
		})
		.waitFor();
	await choose("Completed");
	await main
		.getByRole("link", { name: /Document keyboard shortcuts/ })
		.waitFor();
	assert.equal(await main.locator("#rows a").count(), 1);
	await choose("All");
	await main
		.getByRole("link", { name: /Queued maintenance request 44/ })
		.waitFor();
	if (evidence) {
		await page.screenshot({
			path: join(evidence, "after.png"),
			animations: "disabled",
		});
	}

	if (evidence) {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.screenshot({
			path: join(evidence, "after-mobile.png"),
			animations: "disabled",
		});
		await page.setViewportSize({ width: 1440, height: 980 });
	}

	await choose("In review");
	const reviewLink = main.getByRole("link", {
		name: /Verify the release installer.*PR merged/,
	});
	await reviewLink.waitFor();
	assert.equal(await main.locator("#rows a").count(), 1);
	await reviewLink.press("Enter");
	await main.getByText("Revised installer evidence").waitFor();
	assert.equal(
		await main.getByRole("region", { name: "Workers" }).isVisible(),
		false,
	);
	await main.getByText("Worker sessions", { exact: true }).click();
	await main.getByRole("region", { name: "Workers" }).waitFor();
	await main
		.getByRole("button", { name: `Review ${first}`, exact: true })
		.click();
	await main.getByText("Initial installer evidence").waitFor();
	assert.equal(
		await main.getByRole("button", { name: "Mark as done" }).count(),
		0,
	);
	await page.reload();
	await main.getByText("Initial installer evidence").waitFor();
	await main.getByRole("link", { name: "Review result and feedback" }).click();
	await page.getByText("Initial installer evidence").waitFor();
	await page.getByRole("link", { name: "Back to objective" }).click();
	await main.getByText("Initial installer evidence").waitFor();
	assert.equal(new URL(page.url()).hash, `#objective/release?review=${first}`);

	await main
		.getByRole("button", { name: `Review ${latest}`, exact: true })
		.click();
	await main.getByRole("button", { name: "Mark as done" }).click();
	await page
		.getByRole("alertdialog")
		.getByRole("button", { name: "Mark as done" })
		.click();
	await main.getByText("Review accepted", { exact: true }).waitFor();

	await page.goto(
		new URL(`#inbox?decision=${encodeURIComponent(format.ref)}`, address).href,
	);
	const decisionHeading = main.getByRole("heading", {
		name: "Keep CSV as the default format?",
	});
	await decisionHeading.waitFor();
	assert.ok(
		await decisionHeading.evaluate((el) => el === document.activeElement),
	);
	assert.equal(
		await main
			.getByText("Synthetic activity update 1", { exact: true })
			.isVisible(),
		false,
	);
	assert.equal(
		await main
			.getByText("Keep one reusable synthetic audit fixture.", { exact: true })
			.isVisible(),
		false,
	);
	if (evidence) {
		await page.screenshot({
			path: join(evidence, "after-inbox.png"),
			animations: "disabled",
		});
	}
	const decision = main.locator(`[id="entry-${format.ref}"]`);
	await decision.getByRole("button", { name: "Choose an option" }).click();
	const dialog = page.getByRole("dialog");
	await dialog.getByRole("combobox", { name: "Answer" }).click();
	await dialog.getByRole("option", { name: "Keep it" }).click();
	await dialog.getByRole("button", { name: "Resolve decision" }).click();
	await decision.waitFor({ state: "detached" });
	await main
		.getByRole("heading", {
			name: "Include archived records in scheduled exports?",
		})
		.waitFor();
	await main.locator("#notifications > summary").click();
	await main
		.getByText("Synthetic activity update 1", { exact: true })
		.waitFor();
	await main.locator("#practice-suggestions > summary").click();
	await main
		.getByText("Keep one reusable synthetic audit fixture.", { exact: true })
		.waitFor();
	await page.goto(new URL("#objective/export-format", address).href);
	await main.getByText("Recorded decisions", { exact: false }).click();
	await main.getByText("Keep it", { exact: true }).waitFor();

	await page.goto(new URL("#all", address).href);
	await main
		.getByRole("link", { name: /Queued maintenance request 44/ })
		.waitFor();
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(new URL("#home", address).href);
	await title.waitFor();
	assert.ok(await main.evaluate((el) => el.scrollWidth <= el.clientWidth));

	await page.locator("#menu").click();
	await checkSidebar();
	await page.locator("#menu").click();
	await main.getByRole("button", { name: "New objective" }).press("Enter");
	await dialog
		.getByRole("textbox", { name: "Request" })
		.fill("Check mobile navigation on the release build.");
	assert.equal(
		await dialog.getByRole("combobox", { name: "Triage runtime" }).isVisible(),
		false,
	);
	await dialog.getByText("Advanced options", { exact: true }).click();
	await dialog.getByRole("button", { name: "Direct objective" }).click();
	assert.equal(
		await dialog.getByRole("textbox", { name: "Request" }).textContent(),
		"Check mobile navigation on the release build.",
	);
	await dialog.getByRole("button", { name: "Add to queue" }).click();
	await main
		.getByRole("heading", {
			name: "Check mobile navigation on the release build.",
		})
		.waitFor();
} finally {
	await browser.close();
	server.stop(true);
	rmSync(temp, { recursive: true, force: true });
}
