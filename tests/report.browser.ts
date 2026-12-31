import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { Kiros } from "../src/core";
import { git } from "../src/project";
import { serveWeb } from "../src/web";
import { isolateBrowserTest } from "./fixtures/isolated-path";

isolateBrowserTest(import.meta.path);
const temp = mkdtempSync(join(tmpdir(), "kiros-report-"));
process.env.KIROS_HOME = join(temp, "catalog");
const root = join(temp, "orders");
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
	call("objective.add", { id, intent: "Export orders" });
	call("objective.start", { id });
	const template = readFileSync(
		join(
			import.meta.dir,
			"../skills/kiros-feature-review/review-template.html",
		),
		"utf8",
	);
	const figure = (caption: string) =>
		`<figure><img alt="${caption}" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1400' height='900'%3E%3C/svg%3E"><figcaption>${caption}</figcaption></figure>`;
	const html = template.replace('lang="fr"', 'lang="en"').replace(
		/<main>[\s\S]*?<\/main>/,
		`<main>
 <h1>Export orders</h1><h2>Context</h2><p>Keep column headings when the list is empty.</p>
 <h2>Result</h2><div class="captures">${figure("Before export")}${figure("After export")}</div>
 <script>document.querySelector("h1").remove()</script></main>`,
	);
	const { number } = call("objective.finish", {
		id,
		body: "Export orders",
		html,
		deliverables: ["artifact"],
	}) as { number: number };
	const page = await browser.newPage({
		viewport: { width: 1280, height: 800 },
	});
	page.setDefaultTimeout(5000);
	const errors: Error[] = [];
	page.on("pageerror", (error) => errors.push(error));
	await page.goto(
		new URL(`read?objective=${id}&number=${number}`, address).href,
	);
	const doc = page.frameLocator("#artifact");
	await doc.getByRole("navigation", { name: "Contents" }).waitFor();
	// The viewer's controls run, but scripts supplied in a report must not run.
	assert.equal(await doc.locator("h1").textContent(), "Export orders");
	assert.equal(await doc.locator("body").evaluate(() => window.origin), "null");
	const paragraph = doc.locator("main > p").first();
	await paragraph.evaluate((el) => {
		const range = document.createRange();
		range.setStart(el.childNodes[0], 5);
		range.setEnd(el.childNodes[0], 20);
		getSelection()?.addRange(range);
	});
	await doc.getByRole("button", { name: "Comment", exact: true }).click();
	const quote = page.locator("#reader-context q");
	await quote.waitFor();
	assert.equal(await quote.textContent(), "column headings");
	await page.getByRole("button", { name: "Close panel" }).click();
	await doc.getByRole("link", { name: "Result" }).click();
	await page.setViewportSize({ width: 390, height: 780 });
	await doc.getByRole("button", { name: /Enlarge.*Before/ }).click();
	const viewer = doc.getByRole("dialog");
	await viewer.getByRole("button", { name: "Next image" }).click();
	assert.equal(await viewer.locator("p").textContent(), "After export");
	await viewer.getByRole("button", { name: "Actual size" }).click();
	assert.equal(
		await viewer.locator("img").evaluate((img) => img.clientWidth),
		1400,
	);
	assert.equal(
		await doc.locator("body").evaluate((el) => el.scrollWidth <= innerWidth),
		true,
	);
	await viewer.getByRole("button", { name: "Comment", exact: true }).click();
	await page.getByText("After export", { exact: true }).waitFor();
	await page.locator("#reader-context .reader-citation").click();
	await doc.locator("figure[data-quoted]").waitFor();
	assert.deepEqual(call("feedback.list", { id }), []);
	assert.deepEqual(errors, []);
	console.log(
		"Verified sandboxed comments, image navigation, mobile zoom and return to the quoted figure without submitting feedback.",
	);
} finally {
	await browser.close();
	server.stop(true);
	core.close();
	rmSync(temp, { recursive: true, force: true });
}
