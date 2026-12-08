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
	const intent = Array(8)
		.fill("Review release notes for the upcoming release.")
		.join("\n");
	call("objective.add", { intent });
	call("objective.start");
	call("objective.plan", {
		playbook: "feature",
		title: "Review release notes",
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
	const row = page
		.locator("#rows")
		.getByRole("link", { name: /Review release notes/ });
	await row.waitFor();
	await press("j");
	assert.ok(await row.evaluate((el) => el === document.activeElement));
	await press("h");
	assert.ok(
		await row.evaluate((el) => el === document.activeElement),
		"h leaves focus on the objective",
	);
	await press("?");
	await page.getByRole("heading", { name: "Keyboard shortcuts" }).waitFor();
	await press("Escape");
	assert.ok(await row.evaluate((el) => el === document.activeElement));
	await press("l");
	await page.getByRole("heading", { name: "Review 1" }).waitFor();
	const prompt = page.locator(".objective-intent");
	const showMore = page.getByText("Show more", { exact: true });
	const showLess = page.getByText("Show less", { exact: true });
	const disclosure = page.locator(".objective-intent-disclosure summary");
	await showMore.waitFor();
	const isClamped = () =>
		prompt.evaluate(
			(el) =>
				getComputedStyle(el).webkitLineClamp === "3" &&
				el.scrollHeight > el.clientHeight,
		);
	assert.equal(await prompt.textContent(), intent);
	assert.ok(await isClamped());
	await disclosure.press("Enter");
	await showLess.waitFor();
	assert.ok(
		await prompt.evaluate((el) => el.scrollHeight === el.clientHeight),
		"The expanded prompt displays all lines",
	);
	call("objective.context", { text: "The operator opened the prompt." });
	await page.getByText("The operator opened the prompt.").waitFor();
	assert.ok(await showLess.isVisible());
	assert.ok(await disclosure.evaluate((el) => el.matches(":focus")));
	await page.setViewportSize({ width: 390, height: 700 });
	await showLess.click();
	await showMore.waitFor();
	assert.ok(await isClamped());
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.getByRole("button", { name: "Work queue" }).focus();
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
	const currentNav = page.locator('#nav a[aria-current="page"]');
	const focusSidebar = async () => {
		await press("Control+h");
		assert.ok(
			await currentNav.evaluate((el) => el.matches(":focus")),
			"Ctrl+H focuses the current sidebar link",
		);
	};
	await focusSidebar();
	await press("n");
	await page.keyboard.type("keep this h literal");
	assert.equal(await input.inputValue(), "keep this h literal");
	await focusSidebar();
	assert.equal(await page.locator("dialog[open]").count(), 0);

	await press("g");
	await press("q");
	await row.waitFor();
	const filter = page.getByRole("searchbox", { name: "Filter objectives" });
	await filter.fill("Review");
	await focusSidebar();
	assert.equal(await filter.inputValue(), "Review");
	const owners = page.getByRole("combobox", { name: "Filter by agent" });
	await owners.press("Enter");
	assert.equal(await owners.getAttribute("aria-expanded"), "true");
	await focusSidebar();
	assert.equal(await owners.getAttribute("aria-expanded"), "false");

	await page.setViewportSize({ width: 390, height: 700 });
	await press("?");
	await page.getByRole("checkbox").uncheck();
	await focusSidebar();
	assert.equal(
		await page.locator("#menu").getAttribute("aria-expanded"),
		"true",
	);
	const shortId = "short-prompt";
	core.call({
		method: "objective.add",
		params: {
			id: shortId,
			intent:
				"Check the release checklist and confirm that the uploaded installer matches the version listed in the notes. Record the installer version beside the release link. Use the same version in the download page and the update announcement.",
		},
	});
	core.call({ method: "objective.start", params: { id: shortId } });
	core.call({
		method: "objective.plan",
		params: {
			id: shortId,
			title: "Check installer version",
			playbook: "feature",
			steps: [{ id: "check", title: "Check the version" }],
		},
	});
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.goto(new URL(`#objective/${shortId}`, address).href);
	await page
		.getByRole("heading", { name: "Check installer version" })
		.waitFor();
	assert.equal(await showMore.isVisible(), false);
	await page.setViewportSize({ width: 390, height: 700 });
	await showMore.waitFor();
	assert.ok(await isClamped());
	await page.setViewportSize({ width: 1280, height: 720 });
	await showMore.waitFor({ state: "hidden" });
	console.log(
		"Passed prompt expansion, responsive clamping, keyboard navigation, form editing and focus after a live update.",
	);
} finally {
	await browser.close();
	await server.stop(true);
	core.close();
	rmSync(temp, { recursive: true, force: true });
}
