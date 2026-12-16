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
	const terminalColors = await page.evaluate(async () => {
		const module = "/xterm.js";
		const { Terminal } = await import(module);
		const host = document.createElement("div");
		document.body.append(host);
		const terminal = new Terminal();
		try {
			terminal.open(host);
			await new Promise<void>((resolve) =>
				terminal.write("\x1b[38;2;0;255;0;48;2;16;32;48mRGB\x1b[0m", resolve),
			);
			const rows = host.querySelector(".xterm-rows");
			for (let frame = 0; frame < 10; frame++) {
				const cell = [...(rows?.querySelectorAll("span") ?? [])].find(
					(span) => span.textContent === "RGB",
				);
				if (cell) {
					const { color, backgroundColor } = getComputedStyle(cell);
					return { color, backgroundColor };
				}
				await new Promise(requestAnimationFrame);
			}
		} finally {
			terminal.dispose();
			host.remove();
		}
	});
	assert.deepEqual(terminalColors, {
		color: "rgb(0, 255, 0)",
		backgroundColor: "rgb(16, 32, 48)",
	});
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

	const note = "A long execution note.\n".repeat(90).trimEnd();
	call("objective.context", { text: note });
	await page.getByText(note, { exact: true }).waitFor();
	const frame = page.locator("#view");
	const header = page.locator(".work > header");
	const rail = page.locator("#rail");
	const title = page.getByRole("heading", { name: "Review release notes" });
	for (const { width, height, keepsTitle } of [
		{ width: 1280, height: 720, keepsTitle: true },
		{ width: 390, height: 700, keepsTitle: true },
		{ width: 390, height: 320, keepsTitle: false },
	]) {
		await page.setViewportSize({ width, height });
		await page.goto(new URL("#objective/release", address).href);
		await title.waitFor();
		await frame.focus();
		const paneSelector = keepsTitle ? "#objective-body" : "#view";
		const pane = page.locator(paneSelector);
		const frameBox = await frame.boundingBox();
		assert.ok(frameBox);
		assert.ok(
			frameBox.y + frameBox.height <= height,
			`Detail frame bottom ${frameBox.y + frameBox.height} exceeds the ${height}px viewport`,
		);
		const paneBox = await pane.boundingBox();
		assert.ok(paneBox);
		const chrome = [header, frame, ...(width > 780 ? [rail] : [])];
		if (keepsTitle) chrome.push(title);
		const bounds = () => Promise.all(chrome.map((part) => part.boundingBox()));
		const before = await bounds();

		await pane.evaluate((el) => {
			el.removeAttribute("data-wheel-settled");
			el.addEventListener(
				"scrollend",
				() => el.setAttribute("data-wheel-settled", ""),
				{ once: true },
			);
		});
		await page.mouse.move(paneBox.x + 8, paneBox.y + 8);
		await page.mouse.wheel(0, 240);
		await page.waitForFunction(
			(selector) =>
				document.querySelector(selector)?.hasAttribute("data-wheel-settled"),
			paneSelector,
		);
		const wheelOffset = await pane.evaluate((el) => el.scrollTop);
		assert.ok(wheelOffset > 0);
		await press("Control+d");
		await page.waitForFunction(
			({ selector, offset }) =>
				(document.querySelector(selector)?.scrollTop ?? offset) > offset,
			{ selector: paneSelector, offset: wheelOffset },
		);
		const downOffset = await pane.evaluate((el) => el.scrollTop);
		await press("Control+u");
		await page.waitForFunction(
			({ selector, offset }) =>
				(document.querySelector(selector)?.scrollTop ?? offset) < offset,
			{ selector: paneSelector, offset: downOffset },
		);
		assert.deepEqual(await bounds(), before);
		await pane.evaluate((el) => el.scrollTo(0, el.scrollHeight));
		await page.mouse.wheel(0, 3000);
		await page.evaluate(
			() =>
				new Promise((resolve) =>
					requestAnimationFrame(() => requestAnimationFrame(resolve)),
				),
		);
		assert.equal(await page.evaluate(() => window.scrollY), 0);
		assert.deepEqual(await bounds(), before);
		console.log(
			`Detail ${width}×${height}: frame stays within the viewport after wheel and keyboard scrolling.`,
		);
	}
	for (const { width, height, selector } of [
		{ width: 390, height: 320, selector: "#view" },
		{ width: 1280, height: 720, selector: "#objective-body" },
	]) {
		await page.setViewportSize({ width, height });
		await page.goto(new URL("#objective/release", address).href);
		await title.waitFor();
		const pane = page.locator(selector);
		await pane.evaluate((el) => el.scrollTo(0, 250));
		const text = `Refresh the detail while scrolled at width ${width}.`;
		call("objective.context", { text });
		await page.getByText(text).waitFor();
		assert.equal(await pane.evaluate((el) => el.scrollTop), 250);
	}

	await press("n");
	const input = page.getByRole("textbox", { name: "Request" });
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

	for (let index = 1; index <= 24; index++) {
		core.call({
			method: "objective.add",
			params: { id: `scroll-${index}`, intent: `Scroll objective ${index}` },
		});
	}
	const rows = page.locator("#rows");
	const last = rows.getByRole("link", { name: /Scroll objective 1\b/ });
	const scrollOffset = () => rows.evaluate((el) => el.scrollTop);
	for (const { route, heading, width, height, count } of [
		{
			route: "#queued",
			heading: "Queued",
			width: 1100,
			height: 360,
			count: 24,
		},
		{
			route: "#all",
			heading: "All objectives",
			width: 390,
			height: 320,
			count: 25,
		},
	]) {
		await page.setViewportSize({ width, height });
		await page.goto(new URL(route, address).href);
		await page.getByRole("heading", { name: heading }).waitFor();
		await page.locator("#view").focus();
		const first = rows.getByRole("link").first();
		await first.waitFor();
		assert.equal(await rows.getByRole("link").count(), count);

		await first.hover();
		await page.mouse.wheel(0, 3000);
		await page.waitForFunction(() => {
			const last = document.querySelector(
				'#rows a[href="#objective/scroll-1"]',
			);
			return last && last.getBoundingClientRect().bottom <= window.innerHeight;
		});
		const pageOffset = await page.evaluate(() => window.scrollY);
		console.log(
			`${route} ${width}×${height}: page scrollY=${pageOffset} after wheel to last row.`,
		);
		assert.equal(
			pageOffset,
			0,
			"The last objective is reachable without scrolling the page",
		);
		assert.ok((await scrollOffset()) > 0);

		await press("g");
		await press("g");
		assert.ok(await first.evaluate((el) => el.matches(":focus")));
		assert.ok(
			await first.evaluate((el) => {
				const row = el.getBoundingClientRect();
				const list = el.closest("#rows")?.getBoundingClientRect();
				return list && row.top >= list.top && row.bottom <= list.bottom;
			}),
		);
		const firstOffset = await scrollOffset();
		await press("Control+d");
		const downOffset = await scrollOffset();
		assert.ok(downOffset > firstOffset);
		await press("Control+u");
		assert.ok((await scrollOffset()) < downOffset);
		await press("j");
		assert.ok(
			await rows
				.getByRole("link")
				.nth(1)
				.evaluate((el) => el.matches(":focus")),
		);
		await press("k");
		assert.ok(await first.evaluate((el) => el.matches(":focus")));
		await press("G");
		assert.ok(await last.evaluate((el) => el.matches(":focus")));
		assert.equal(await page.evaluate(() => window.scrollY), 0);
	}
	const offsetAtLast = await scrollOffset();
	await page.route("**/api", async (route) => {
		if (route.request().postDataJSON().method !== "web.overview")
			return route.continue();
		const response = await route.fetch();
		const json: { objectives: { id: string; ownerRuntime: string | null }[] } =
			await response.json();
		const owned = json.objectives.find(({ id }) => id === "scroll-24");
		assert.ok(owned);
		owned.ownerRuntime = "codex";
		await route.fulfill({ response, json });
	});
	const codex = page
		.locator('#view .select[data-name="owner"]')
		.getByRole("option", {
			name: "Codex",
			exact: true,
			includeHidden: true,
		});
	await codex.waitFor({ state: "attached" });
	assert.equal(await scrollOffset(), offsetAtLast);
	assert.ok(await last.evaluate((el) => el.matches(":focus")));
	await filter.fill("Scroll objective 2");
	assert.equal(await rows.getByRole("link").count(), 6);
	await owners.click();
	await codex.click();
	assert.equal(await rows.getByRole("link").count(), 1);
	await rows.getByRole("link").click();
	await page.getByRole("heading", { name: "Scroll objective 24" }).waitFor();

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

	const queue = await browser.newPage();
	let anotherMerge = false;
	let ciMerged = false;
	await queue.route("**/api", async (route) => {
		if (route.request().postDataJSON().method !== "web.overview")
			return route.continue();
		const response = await route.fetch();
		const json = await response.json();
		const release = json.objectives.find(
			(job: { id: string }) => job.id === id,
		);
		assert.ok(release);
		const job = (
			id: string,
			title: string,
			status: string,
			pullRequest: { state: string; reason?: string; stale?: boolean } | null,
		) => ({ ...release, id, title, status, phase: status, pullRequest });
		json.objectives = [
			job("report", "Standalone report", "done", null),
			job(
				"ci",
				"CI fixture",
				"done",
				ciMerged ? { state: "merged" } : { state: "open", reason: "ci" },
			),
			job("review", "Human review", "done", {
				state: "open",
				reason: "review",
			}),
			job("merged", "Merged fixture", "done", { state: "merged" }),
			job("unknown", "Unavailable PR", "done", { state: "open", stale: true }),
			job("closed", "Closed fixture", "done", { state: "closed" }),
			job("unpublished", "Unpublished fixture", "done", {
				state: "unpublished",
			}),
			job("running", "Running objective", "active", null),
			job("stopped", "Stopped objective", "stopped", null),
		];
		if (anotherMerge)
			json.objectives.push(
				job("another-merge", "Another merged fixture", "done", {
					state: "merged",
				}),
			);
		await route.fulfill({ response, json });
	});
	await queue.goto(address);
	const queueRows = queue.locator("#rows");
	const openPrs = queueRows.locator("#group-pr-open");
	const merged = queueRows.locator("#group-merged");
	const ci = queueRows.getByRole("link", {
		name: /CI fixture.*CI pending or failing/,
	});
	await ci.waitFor();
	await queueRows
		.getByRole("link", { name: /Human review.*Waiting for review/ })
		.waitFor();
	await queueRows
		.getByRole("link", { name: /Unavailable PR.*PR status out of date/ })
		.waitFor();
	await queueRows
		.getByRole("link", { name: /Closed fixture.*PR closed without merging/ })
		.waitFor();
	await queueRows
		.getByRole("link", { name: /Unpublished fixture.*PR not published/ })
		.waitFor();
	await queueRows.locator("#group-running").waitFor();
	await queueRows.locator("#group-done").waitFor();
	await queueRows.locator("#group-stopped").waitFor();
	await openPrs.press("Enter");
	await ci.waitFor({ state: "hidden" });
	await queueRows
		.getByRole("link", { name: /Merged fixture.*PR merged/ })
		.waitFor();
	await merged.press("Space");
	await queueRows
		.getByRole("link", { name: /Merged fixture/ })
		.waitFor({ state: "hidden" });
	anotherMerge = true;
	await merged.getByText("2", { exact: true }).waitFor();
	assert.ok(await merged.evaluate((el) => el.matches(":focus")));
	assert.ok(
		await merged.evaluate((el) => !el.parentElement?.hasAttribute("open")),
	);
	assert.ok(
		await openPrs.evaluate((el) => !el.parentElement?.hasAttribute("open")),
	);

	const running = queueRows.getByRole("link", { name: /Running objective/ });
	await running.focus();
	await queue.keyboard.press("j");
	const attention = queueRows.getByRole("link", { name: /Unavailable PR/ });
	assert.ok(await attention.evaluate((el) => el.matches(":focus")));
	await queue
		.getByRole("searchbox", { name: "Filter objectives" })
		.fill("CI fixture");
	assert.equal(await queue.locator("#count").textContent(), "1");
	assert.equal(await ci.isVisible(), false);
	await openPrs.press("Space");
	await ci.waitFor();
	await queue.getByRole("searchbox", { name: "Filter objectives" }).clear();
	assert.ok(
		await merged.evaluate((el) => !el.parentElement?.hasAttribute("open")),
	);
	await ci.focus();
	ciMerged = true;
	await merged.getByText("3", { exact: true }).waitFor();
	assert.ok(await merged.evaluate((el) => el.matches(":focus")));
	await page.goto(new URL("#objective/scroll-1", address).href);
	await page.getByRole("button", { name: "Add prerequisite" }).click();
	await page.getByRole("combobox", { name: "Start after" }).click();
	await page.getByRole("option", { name: "PR merged" }).click();
	await page.locator("#ok").click();
	const remove = page.locator('[data-action="remove-dependency"]');
	await remove.waitFor();
	assert.equal(await page.locator('[data-action="run"]').count(), 0);
	await remove.click();
	await page.locator("#ok").click();
	await page.locator('[data-action="run"]').waitFor();
	await page.locator('[data-action="hold"]').click();
	await page.locator("#field-text").fill("Which dataset?");
	await page.locator("#ok").click();
	await page.getByRole("heading", { name: "Which dataset?" }).waitFor();
	assert.equal(await page.locator('[data-action="run"]').count(), 0);
	const updating = await browser.newPage({
		viewport: { width: 950, height: 440 },
	});
	await updating.goto(new URL("#all", address).href);
	const search = updating.locator("#query");
	await search.fill("Scroll objective");
	await updating.locator("#view").focus();
	const queueOffset = await updating.locator("#rows").evaluate((el) => {
		el.scrollTop = 180;
		return el.scrollTop;
	});
	assert.ok(queueOffset > 0);
	await updating
		.getByRole("button", { name: "New request", exact: true })
		.click();
	const draft = updating.getByRole("textbox", { name: "Request" });
	await draft.fill("Keep my draft");
	await updating.evaluate(() => {
		document.documentElement.dataset.instance = "previous";
		document.dispatchEvent(new Event("visibilitychange"));
	});
	assert.equal(await draft.inputValue(), "Keep my draft");
	await updating.locator("#cancel").click();
	await updating.evaluate(() =>
		document.dispatchEvent(new Event("visibilitychange")),
	);
	await updating.getByText("Kiros updated.", { exact: true }).waitFor();
	assert.equal(await search.inputValue(), "Scroll objective");
	assert.equal(
		await updating.locator("#rows").evaluate((el) => el.scrollTop),
		queueOffset,
	);
	assert.equal(new URL(updating.url()).hash, "#all");

	await updating.keyboard.press("Control+k");
	await updating
		.getByRole("option", { name: "New request", exact: true })
		.waitFor();
	await updating.keyboard.press("Enter");
	await draft.fill("Check why the activity filter resets.");
	await updating
		.getByText("Requirements and prior decisions", { exact: true })
		.click();
	await updating
		.getByLabel("Attachments and references")
		.fill("docs/activity.md");
	await updating
		.getByLabel("Explicit requirements")
		.fill("Keep the selected filter.");
	await updating
		.getByLabel("Prior decisions")
		.fill("Use the existing queue controls.");
	await updating
		.getByLabel("Also authorize one owner", { exact: false })
		.check();
	await updating.setViewportSize({ width: 1440, height: 900 });
	if (evidence)
		await updating.screenshot({ path: join(evidence, "request.png") });
	await updating.getByText("Advanced options", { exact: true }).click();
	await updating
		.getByRole("button", { name: "Direct objective", exact: true })
		.click();
	assert.equal(
		await draft.inputValue(),
		"Check why the activity filter resets.",
	);
	await draft.fill("Keep the typed request when switching modes.");
	await updating
		.getByRole("button", { name: "Back to triage", exact: true })
		.click();
	assert.equal(
		await draft.inputValue(),
		"Keep the typed request when switching modes.",
	);
	await updating.getByText("Advanced options", { exact: true }).click();
	await updating
		.getByRole("button", { name: "Direct objective", exact: true })
		.click();
	assert.equal(
		await updating.getByLabel("Attachments and references").inputValue(),
		"docs/activity.md",
	);
	assert.equal(
		await updating
			.getByLabel("Also authorize one owner", { exact: false })
			.count(),
		0,
	);
	await updating.getByRole("combobox", { name: "Wait for objective" }).click();
	await updating.locator('#select-parent-list [data-value="release"]').click();
	await updating.getByRole("combobox", { name: "Start after" }).click();
	await updating
		.getByRole("option", { name: "PR merged", exact: true })
		.click();
	if (evidence)
		await updating.screenshot({ path: join(evidence, "classic.png") });
	await updating
		.getByRole("button", { name: "Add to queue", exact: true })
		.click();
	await updating
		.getByRole("heading", {
			name: "Keep the typed request when switching modes.",
		})
		.waitFor();
	const created = (
		core.call({ method: "objective.list" }) as { id: string; intent: string }[]
	).find((item) =>
		item.intent.startsWith("Keep the typed request when switching modes."),
	);
	assert.ok(created);
	assert.equal(
		created.intent,
		[
			"Keep the typed request when switching modes.",
			"Attachment: docs/activity.md",
			"Requirement: Keep the selected filter.",
			"Prior decision: Use the existing queue controls.",
		].join("\n"),
	);
	const queued = core.call({
		method: "objective.get",
		params: { id: created.id },
	}) as {
		status: string;
		owner: unknown;
		gate: { waitsFor: { id: string; when: string }[] };
	};
	assert.equal(queued.status, "queued");
	assert.equal(queued.owner, null);
	assert.deepEqual(queued.gate.waitsFor, [{ id: "release", when: "merged" }]);
	assert.deepEqual(core.call({ method: "request.list" }), []);
	console.log(
		"Passed objective list scrolling, PR groups and filters, prompt expansion, responsive clamping, keyboard navigation, form editing and focus after a live update.",
	);
} finally {
	await browser.close();
	await server.stop(true);
	core.close();
	rmSync(temp, { recursive: true, force: true });
}
