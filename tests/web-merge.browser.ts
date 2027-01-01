import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { Kiros } from "../src/core";
import { git } from "../src/project";
import { serveWeb } from "../src/web";
import { isolateBrowserTest } from "./fixtures/isolated-path";

isolateBrowserTest(import.meta.path);
const temp = mkdtempSync(join(tmpdir(), "kiros-web-merge-"));
process.env.KIROS_HOME = join(temp, "catalog");
const root = join(temp, "project");
mkdirSync(root);
git(root, "init", "-q");
git(root, "config", "user.name", "Operator");
git(root, "config", "user.email", "operator@localhost");
git(root, "commit", "--allow-empty", "-qm", "Initial commit");
const core = new Kiros(root);
const { address, server } = serveWeb(core);
const browser = await chromium.launch();

try {
	const call = (method: string, params = {}) => core.call({ method, params });
	call("project.configure", {
		practices: { instructions: "", checks: [] },
		storage: "local",
	});
	const id = "orders";
	call("objective.add", {
		id,
		intent: "Test order exports",
		deliverables: ["pr"],
	});
	const { workspace } = call("objective.start", { id }) as {
		workspace: string;
	};
	const path = "orders.test.ts";
	writeFileSync(join(workspace, path), "test('orders', () => {});\n");
	git(workspace, "add", path);
	git(workspace, "commit", "-qm", "test: cover order exports");
	call("objective.finish", {
		id,
		body: "Orders tested",
		mergeProof: { scopePaths: [path], outsideScope: [], unverified: [] },
		html: '<!doctype html><html lang="en"><h1>Test order exports</h1><p data-kiros-review-evidence>Checked order exports.</p><dl><dd data-kiros-review-risk>Original notes.</dd></dl></html>',
	});
	const page = await browser.newPage();
	page.setDefaultTimeout(5000);
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true }).click();
	async function choose(name: string, option: string) {
		await page.getByRole("combobox", { name }).click();
		await page.getByRole("option", { name: option, exact: true }).click();
	}
	const settings = new URL("#settings", address).href;
	const review = new URL("#objective/orders", address).href;
	await page.goto(settings);
	await page.getByText("Every pull request requires human review.").waitFor();
	await button("Edit merge rules");
	await choose("Eligible changes", "New tests and exact renames");
	await button("Save");
	await page.getByText(/Only new tests/).waitFor();
	await page.goto(review);
	const decision = page.getByRole("region", {
		name: "Eligible for automatic merge",
	});
	await decision.getByText(/orders\.test\.ts/).waitFor();
	await decision.getByText(/Observation mode only/).waitFor();
	const html = page.frameLocator(".review-frame");
	await html.getByText("Eligible for automatic merge").waitFor();
	await page.goto(settings);
	await button("Edit merge rules");
	await choose("Mode", "Automatic merge");
	await page.getByLabel(/Human review paths/).fill(path);
	await button("Save");
	await page.getByText(path, { exact: true }).waitFor();
	await button("Edit independent review");
	await choose("Pull requests", "Always require review");
	await button("Save");
	await page.getByText(/Required for every pull request/).waitFor();
	await page.reload();
	await page.getByText(/Required for every pull request/).waitFor();
	await page.goto(review);
	const blocked = page.getByRole("region", { name: "Human review required" });
	await blocked.getByText(/orders\.test\.ts/).waitFor();
	await html.getByText("Human review required").waitFor();
	await html.getByText("Original notes.", { exact: false }).waitFor();
	assert.doesNotMatch((await blocked.textContent()) ?? "", /level|risk/i);
	console.log(
		"Verified merge settings, independent review, eligibility and human review in the objective and HTML review.",
	);
} finally {
	await browser.close();
	await server.stop(true);
	core.close();
	rmSync(temp, { recursive: true, force: true });
}
