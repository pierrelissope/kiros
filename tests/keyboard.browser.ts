import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { Kiros } from "../src/core";
import { git } from "../src/project";
import { serveWeb } from "../src/web";

const browser = await chromium.launch();
const temp = mkdtempSync(join(tmpdir(), "kiros-keyboard-"));
process.env.KIROS_HOME = join(temp, "catalog");
const root = join(temp, "project");
mkdirSync(root);
git(root, "init", "-q");
git(root, "config", "user.name", "Operator");
git(root, "config", "user.email", "operator@localhost");
git(root, "commit", "--allow-empty", "-qm", "Initial commit");
const core = new Kiros(root);
const { address, server } = serveWeb(core);
try {
	core.call({
		method: "project.configure",
		params: {
			practices: { instructions: "Review the notes", checks: [] },
			storage: "local",
		},
	});
	const id = "release";
	const call = (method: string, params = {}) =>
		core.call({ method, params: { id, ...params } });
	call("objective.add", { intent: "Review release notes" });
	call("objective.start");
	call("objective.plan", {
		playbook: "feature",
		steps: [{ id: "read", title: "Read the notes" }],
	});
	call("step.start", { step: "read" });
	call("step.done", { step: "read", evidence: "Read the notes" });
	call("objective.finish", {
		body: "Release note.\n\n".repeat(90),
		deliverables: ["report"],
	});

	const page = await browser.newPage();
	const press = (key: string) => page.keyboard.press(key);
	await page.goto(address);
	const row = page.getByRole("link", { name: /Review release notes/ });
	await row.waitFor();
	await press("j");
	assert.ok(await row.evaluate((el) => el === document.activeElement));
	await press("?");
	await page.getByRole("heading", { name: "Keyboard shortcuts" }).waitFor();
	await press("Escape");
	assert.ok(await row.evaluate((el) => el === document.activeElement));
	await press("l");
	await page.getByRole("heading", { name: "Review 1" }).waitFor();
	const review = page.locator(".saved-review > .review-text");
	for (
		let i = 0;
		i < 10 && !(await review.evaluate((el) => el.matches(":focus")));
		i++
	)
		await press("j");
	assert.ok(await review.evaluate((el) => el.matches(":focus")));
	await press("Control+d");
	const offset = await review.evaluate((el) => el.scrollTop);
	assert.ok(offset > 0);
	call("objective.context", {
		text: "The operator added context while reading.",
	});
	await page.getByText("The operator added context while reading.").waitFor();
	assert.ok(await review.evaluate((el) => el.matches(":focus")));
	assert.equal(await review.evaluate((el) => el.scrollTop), offset);

	await press("n");
	const input = page.getByRole("textbox", { name: "Desired outcome" });
	await input.waitFor();
	await page.keyboard.type("jk ?/ gq n");
	assert.equal(await input.inputValue(), "jk ?/ gq n");
	await press("Escape");
	await press("g");
	await press("i");
	await page.getByRole("heading", { name: "Inbox" }).waitFor();
	console.log(
		"Passed keyboard navigation, form editing and review focus after a live update.",
	);
} finally {
	await browser.close();
	await server.stop(true);
	core.close();
	rmSync(temp, { recursive: true, force: true });
}
