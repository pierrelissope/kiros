import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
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
	await page.goto(new URL("#all", address).href);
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
	await page.getByRole("button", { name: "Objectives", exact: true }).focus();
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
		await pane.evaluate((el) => el.scrollTo(0, 0));
		const paneBox = await pane.boundingBox();
		assert.ok(paneBox);
		const chrome = [header, frame, ...(width > 780 ? [rail] : [])];
		if (keepsTitle) chrome.push(title);
		const bounds = () => Promise.all(chrome.map((part) => part.boundingBox()));
		const before = await bounds();

		await pane.evaluate((el) => {
			el.removeAttribute("data-wheel-settled");
			const settled = () => {
				if (el.scrollTop <= 0) return;
				el.setAttribute("data-wheel-settled", "");
				el.removeEventListener("scrollend", settled);
			};
			el.addEventListener("scrollend", settled);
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
	assert.equal(await input.textContent(), "jk ?/ gq n");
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
	assert.equal(await input.textContent(), "keep this h literal");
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

	await filter.clear();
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
			heading: "Objectives",
			width: 1100,
			height: 360,
			count: 24,
		},
		{
			route: "#all",
			heading: "Objectives",
			width: 390,
			height: 320,
			count: 25,
		},
	]) {
		await page.setViewportSize({ width, height });
		await page.goto(new URL(route, address).href);
		await page.getByRole("heading", { name: heading }).waitFor();
		await page
			.locator(`#status-views [href="${route}"][aria-current="page"]`)
			.waitFor();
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
		) => ({
			...release,
			id,
			title,
			status,
			phase: status,
			pullRequest: pullRequest && {
				...pullRequest,
				review: release.reviewOrder,
			},
		});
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
	await queue.goto(new URL("#all", address).href);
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
	assert.equal(await queue.locator("#count-all").textContent(), "1");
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
	await page.getByText("Objective actions", { exact: true }).press("Enter");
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
		.getByRole("button", { name: "New objective", exact: true })
		.click();
	const draft = updating.getByRole("textbox", { name: "Request" });
	await draft.fill("Keep my draft");
	await updating.evaluate(() => {
		document.documentElement.dataset.instance = "previous";
		document.dispatchEvent(new Event("visibilitychange"));
	});
	assert.equal(await draft.textContent(), "Keep my draft");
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
		.getByRole("option", { name: "New objective", exact: true })
		.waitFor();
	await updating.keyboard.press("Enter");
	const requestText = "Keep the typed request when switching modes.";
	const after = "Keep current behavior after startup.";
	await draft.fill(`${requestText}\n\n${after}`);
	const pngs = await draft.evaluate((el, upper) => {
		const buffers = [];
		for (const color of ["#b63939", "#297bc0"]) {
			const canvas = document.createElement("canvas");
			canvas.width = 120;
			canvas.height = 72;
			const ctx = canvas.getContext("2d");
			if (!ctx) throw Error("Canvas unavailable.");
			ctx.fillStyle = color;
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			const data = canvas.toDataURL().split(",")[1];
			buffers.push(data);
			const node = [...el.childNodes].find((item) =>
				item.textContent?.includes(upper),
			);
			if (!node || node.nodeType !== Node.TEXT_NODE)
				throw Error("No text at the insertion point.");
			const caret = document.createRange();
			caret.setStart(node, upper.length);
			caret.collapse(true);
			el.focus();
			const selection = window.getSelection();
			if (!selection) throw Error("Selection unavailable.");
			selection.removeAllRanges();
			selection.addRange(caret);
			const clipboard = new DataTransfer();
			clipboard.items.add(
				new File(
					[Uint8Array.from(atob(data), (c) => c.charCodeAt(0))],
					"image.png",
					{ type: "image/png" },
				),
			);
			el.dispatchEvent(
				new ClipboardEvent("paste", {
					bubbles: true,
					cancelable: true,
					clipboardData: clipboard,
				}),
			);
		}
		return buffers.reverse();
	}, requestText);
	await draft.locator("img").last().waitFor();
	assert.equal(await draft.locator("img").count(), 2);
	await draft.evaluate((el) => {
		const transfer = new DataTransfer();
		transfer.items.add(
			new File(["temporary spec"], "discard.md", { type: "text/plain" }),
		);
		el.dispatchEvent(
			new DragEvent("drop", {
				bubbles: true,
				cancelable: true,
				dataTransfer: transfer,
			}),
		);
	});
	await draft.getByRole("button", { name: "Remove inline discard.md" }).click();
	assert.equal(await draft.getByText("discard.md", { exact: true }).count(), 0);
	assert.equal(
		await draft
			.getByRole("button", { name: "Remove inline image.png" })
			.count(),
		2,
	);

	assert.equal(
		await draft.evaluate((el) =>
			[...el.querySelectorAll("img")].every(
				(img) => img.complete && img.naturalWidth === 120,
			),
		),
		true,
	);
	assert.equal(
		await updating
			.getByLabel("Start work automatically after triage")
			.isChecked(),
		true,
	);
	await updating.getByLabel("Start work automatically after triage").uncheck();
	await updating.setViewportSize({ width: 1440, height: 900 });
	if (evidence) {
		await updating.screenshot({ path: join(evidence, "request.png") });
		await updating.setViewportSize({ width: 390, height: 840 });
		await updating.screenshot({ path: join(evidence, "request-mobile.png") });
		await updating.setViewportSize({ width: 1440, height: 900 });
	}
	await updating.getByText("Advanced options", { exact: true }).click();
	await updating
		.getByRole("button", { name: "Direct objective", exact: true })
		.click();
	assert.equal(await draft.locator("img").count(), 2);
	await updating
		.getByRole("button", { name: "Back to triage", exact: true })
		.click();
	assert.equal(
		await updating
			.getByLabel("Start work automatically after triage")
			.isChecked(),
		false,
	);
	await updating.getByText("Advanced options", { exact: true }).click();
	await updating
		.getByRole("button", { name: "Direct objective", exact: true })
		.click();
	assert.equal(await draft.locator("img").count(), 2);
	assert.equal(
		await updating.getByLabel("Start work automatically after triage").count(),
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
	const markers = [
		...created.intent.matchAll(/\[attachment:([a-f0-9-]+)\]/g),
	].map((match) => match[1]);
	assert.equal(markers.length, 2);
	assert.ok(created.intent.startsWith(requestText));
	assert.ok(created.intent.endsWith(after));

	const queued = core.call({
		method: "objective.get",
		params: { id: created.id },
	}) as {
		status: string;
		owner: unknown;
		files: { id: string; path: string }[];
		gate: { waitsFor: { id: string; when: string }[] };
	};
	assert.deepEqual(
		markers.map((id) =>
			readFileSync(
				queued.files.find((file) => file.id === id)?.path as string,
			).toString("base64"),
		),
		pngs,
	);
	assert.equal(queued.status, "queued");
	assert.equal(queued.owner, null);
	assert.deepEqual(queued.gate.waitsFor, [{ id: "release", when: "merged" }]);
	await updating.getByRole("button", { name: "Add context" }).click();
	const contextEditor = updating.getByRole("textbox", {
		name: "Context for the agents",
	});
	await contextEditor.fill("Example");
	await contextEditor.press("End");
	await contextEditor.press("Enter");
	await updating
		.context()
		.grantPermissions(["clipboard-read", "clipboard-write"]);
	await updating.evaluate(async (data) => {
		const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
		await navigator.clipboard.write([
			new ClipboardItem({
				"image/png": new Blob([bytes], { type: "image/png" }),
			}),
		]);
	}, pngs[0]);
	await contextEditor.press(
		process.platform === "darwin" ? "Meta+v" : "Control+v",
	);
	await contextEditor.locator("img").waitFor();
	await contextEditor.press("Enter");
	await updating.keyboard.type("Next paragraph");
	await updating.getByRole("button", { name: "Save context" }).click();
	await updating.getByText("Context saved.", { exact: true }).waitFor();
	const saved = core.call({
		method: "objective.get",
		params: { id: created.id },
	}) as {
		notes: { text: string; files: { id: string; path: string }[] }[];
	};
	const contextNote = saved.notes.at(-1);
	assert.ok(contextNote?.files[0]);
	assert.equal(
		contextNote.text,
		`Example\n[attachment:${contextNote.files[0].id}]\nNext paragraph`,
	);
	await updating.reload();
	await updating.locator(".evt img[alt]").waitFor();
	if (evidence)
		await updating.screenshot({ path: join(evidence, "saved-context.png") });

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
