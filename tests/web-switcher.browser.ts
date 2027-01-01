import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright";
import { withCompiledWeb } from "./fixtures/compiled-web";
import { isolateBrowserTest } from "./fixtures/isolated-path";

isolateBrowserTest(import.meta.path);
const evidence = process.env.KIROS_SCREENSHOTS;
if (evidence) mkdirSync(evidence, { recursive: true });

async function filter(page: Page, query: string, top: number) {
	await page.getByRole("searchbox").fill(query);
	await page.locator("#rows").evaluate((rows, y) => (rows.scrollTop = y), top);
	assert.equal(
		await page.locator("#rows").evaluate((rows) => rows.scrollTop),
		top,
	);
}

async function restored(page: Page, address: URL, query: string, top: number) {
	await page.waitForURL(new URL("react#all", address).href);
	await page.waitForFunction(
		(y) => document.querySelector("#rows")?.scrollTop === y,
		top,
	);
	assert.equal(await page.getByRole("searchbox").inputValue(), query);
}

async function holdOverview(page: Page, address: URL) {
	const api = new URL("api", address).href;
	const pending = page.waitForRequest(api);
	const release = Promise.withResolvers<void>();
	await page.route(
		api,
		async (route) => {
			assert.equal(route.request().postDataJSON().method, "web.overview");
			const response = await route.fetch();
			await release.promise;
			if (!route.request().failure()) await route.fulfill({ response });
		},
		{ times: 1 },
	);
	return { pending, release: release.resolve };
}

async function delayedSwitch(
	page: Page,
	project: URL,
	docs: URL,
	destination: URL,
) {
	await page.goto(new URL("react#all", project).href);
	const selector = page.getByRole("combobox", { name: "Switch project" });
	await page.getByText("Review release notes", { exact: true }).waitFor();
	await selector.focus();
	let requests = 0;
	for (const [path, delay] of [
		["react", 850],
		["api", 750],
	] as const) {
		await page.route(new URL(path, docs).href, async (route) => {
			if (path === "api") requests++;
			await Bun.sleep(delay);
			if (!route.request().failure()) await route.continue();
		});
	}
	await page.keyboard.press("d");
	const frames = page.evaluate(async () => {
		let lostFocus = false;
		let restarted = false;
		const states: string[] = [];
		let skeleton: Element | null = null;
		const start = performance.now();
		do {
			await new Promise(requestAnimationFrame);
			const visible = (selector: string) =>
				document
					.querySelector(selector)
					?.checkVisibility({ visibilityProperty: true });
			if (document.activeElement?.id !== "project-select") lostFocus = true;
			if (visible(".queue-loading")) {
				const current = document.querySelector(".queue-loading");
				if (skeleton && skeleton !== current) restarted = true;
				skeleton = current;
			}
			const state = visible(".queue-loading")
				? "loading"
				: visible("#rows")
					? document.querySelector("#rows a")?.textContent?.trim() || "rows"
					: "blank";
			if (states.at(-1) !== state) states.push(state);
		} while (
			performance.now() - start < 1900 ||
			(states.at(-1) === "loading" && performance.now() - start < 5000)
		);
		return { states, lostFocus, restarted };
	});
	await Bun.sleep(300);
	if (destination !== docs)
		await page.keyboard.press(destination === project ? "p" : "w");
	const { states, lostFocus, restarted } = await frames;
	assert(!lostFocus, "Selector lost focus");
	assert(!restarted, "Loading indicator restarted");
	const title =
		destination === docs
			? "Check the manual"
			: destination === project
				? "Review release notes"
				: "Publish website";

	assert.deepEqual(
		states.slice(0, -1),
		["blank", "loading"],
		JSON.stringify(states),
	);
	assert(states.at(-1)?.includes(title), JSON.stringify(states));
	assert.equal(page.url(), new URL("react#all", destination).href);
	assert.equal(requests, destination === docs ? 1 : 0);
	assert(await selector.evaluate((el) => el === document.activeElement));
	assert.equal(
		await selector.inputValue(),
		new URL("react", destination).pathname,
	);
	assert.equal(await page.getByRole("button", { name: "Retry" }).count(), 0);
	await page.close();
}

async function documentSwitch(
	page: Page,
	project: URL,
	docs: URL,
	mode: "slow" | "stop" | "empty" | "reset" | "unavailable",
) {
	await page.goto(new URL("react#all", project).href);
	const selector = page.getByRole("combobox", { name: "Switch project" });
	await selector.waitFor();
	const original = page.getByText("Review release notes", { exact: true });
	await original.waitFor();
	const search = await page.locator("#search").boundingBox();
	assert(search);
	const target = new URL("react", docs).href;
	const client = await page.context().newCDPSession(page);
	await page.route(
		target,
		async (route) => {
			await Bun.sleep(950);
			if (mode === "reset") await route.abort("connectionreset");
			else if (mode === "unavailable")
				await route.fulfill({ status: 503, body: "Service unavailable" });
			else if (mode === "empty") await route.fulfill({ status: 204 });
			else if (!route.request().failure()) await route.continue();
		},
		{ times: 1 },
	);
	await selector.focus();
	const sample = page.evaluate(async () => {
		await new Promise((resolve) =>
			document.addEventListener("change", resolve, { once: true }),
		);
		await new Promise((resolve) => setTimeout(resolve, 500));
		const visible = (selector: string) =>
			!!document
				.querySelector(selector)
				?.checkVisibility({ visibilityProperty: true });
		return {
			loading: visible(".queue-loading"),
			dialog: visible("dialog[open]"),
			oldRows: visible("#rows"),
		};
	});
	const started = page.waitForRequest(target);
	await page.keyboard.press("d");
	await started;
	await Bun.sleep(100);
	if (mode === "empty") await page.mouse.click(search.x + 5, search.y + 5);
	else await page.keyboard.press("Control+k");
	const observed = await Promise.race([
		sample,
		Bun.sleep(1400).then(() => null),
	]);
	assert.deepEqual(observed, { loading: true, dialog: false, oldRows: false });
	if (mode === "stop") {
		await Bun.sleep(100);
		await client.send("Page.stopLoading");
	}
	if (mode !== "slow") {
		const retry = page.getByRole("button", { name: "Retry" });
		await retry.waitFor();
		await original.waitFor();
		assert.equal(page.url(), new URL("react#all", project).href);
		assert(await retry.evaluate((el) => el === document.activeElement));
		await page.keyboard.press("Control+k");
		await page.getByRole("option", { name: /Review release notes/ }).waitFor();
		await page.keyboard.press("Escape");
		if (mode === "empty") {
			await page.route(
				target,
				async (route) => {
					await Bun.sleep(2000);
					await route.continue();
				},
				{ times: 1 },
			);
		}
		await retry.press("Enter");
	}
	await page.waitForURL(new URL("react#all", docs).href);
	await page.getByText("Check the manual", { exact: true }).waitFor();
	assert.equal(await original.count(), 0);
	await page.close();
}

async function switchDuringInboxRetry(page: Page, project: URL, docs: URL) {
	const writes: string[] = [];

	await page.route("**/api", async (route) => {
		const method = route.request().postDataJSON().method;
		if (method === "inbox.resolve") {
			writes.push(route.request().url());
			await route.abort("connectionreset");
		} else if (
			method === "web.overview" &&
			route.request().url().startsWith(docs.href)
		) {
			const response = await route.fetch();
			const json = await response.json();
			json.items = [
				{
					ref: "fixture",
					revision: 1,
					kind: "decision",
					status: "pending",
					objective: "release",
					text: "Fixture decision",
					owner: "Test",
				},
			];
			await route.fulfill({ response, json });
		} else await route.continue();
	});
	await page.goto(new URL("react#all", project).href);
	await page.locator("#project-select").press("d");
	await page.getByText("Check the manual", { exact: true }).waitFor();
	await page.locator('#nav a[href="#inbox"]').click();
	await page.getByText("Write an answer", { exact: true }).click();
	await page.locator("dialog [contenteditable]").fill("test");
	const failed = page.waitForEvent(
		"requestfailed",
		(request) => request.postDataJSON()?.method === "inbox.resolve",
	);
	await page.getByRole("button", { name: "Resolve decision" }).click();
	await failed;
	await page.evaluate(() => history.go(-2));
	await page.getByText("Review release notes", { exact: true }).waitFor();
	await Bun.sleep(750);

	assert.deepEqual(writes, [new URL("api", docs).href]);
	await page.close();
}

await withCompiledWeb(async (browser, project, register) => {
	const docs = register("docs", "Check the manual");
	assert.equal(project.origin, docs.origin);
	assert.notEqual(project.pathname, docs.pathname);
	const context = await browser.newContext();
	context.setDefaultTimeout(5000);
	const errors: string[] = [];
	context.on("page", (tab) =>
		tab.on("pageerror", (error) => errors.push(error.message)),
	);
	const website = register("website", "Publish website");
	for (const destination of [docs, project, website])
		await delayedSwitch(await context.newPage(), project, docs, destination);
	for (const mode of ["slow", "stop", "empty", "reset", "unavailable"] as const)
		await documentSwitch(await context.newPage(), project, docs, mode);
	await switchDuringInboxRetry(await context.newPage(), project, docs);
	const page = await context.newPage();
	const queue = new URL("react#all", project);
	await page.goto(queue.href);
	const notes = page
		.locator("#rows")
		.getByText("Review release notes", { exact: true });
	const manual = page
		.locator("#rows")
		.getByText("Check the manual", { exact: true });
	await notes.waitFor();
	const selector = page.getByRole("combobox", { name: "Switch project" });
	await selector.waitFor();
	if (evidence) {
		await page.evaluate(async () => {
			await document.fonts.ready;
		});
		await page.screenshot({
			path: join(evidence, "switcher.png"),
			animations: "disabled",
		});
	}
	for (const [address, title] of [
		[project, "Review release notes"],
		[docs, "Check the manual"],
	] as const) {
		for (let n = 1; n <= 18; n++) {
			const response = await context.request.post(
				new URL("api", address).href,
				{
					headers: { origin: address.origin },
					data: {
						method: "objective.add",
						params: { id: `task-${n}`, intent: `${title} ${n}` },
					},
				},
			);
			assert(response.ok(), await response.text());
		}
	}
	const other = await context.newPage();
	await other.goto(queue.href);
	await filter(other, "release", 48);
	await page.reload();
	await filter(page, "notes", 128);
	await selector.waitFor();
	const toDocs = "d";
	const toProject = "p";
	const refresh = await holdOverview(page, project);
	await page.evaluate(() =>
		document.dispatchEvent(new Event("visibilitychange")),
	);
	await refresh.pending;
	const delayed = await holdOverview(page, docs);
	await selector.press(toDocs);
	await delayed.pending;
	assert.equal(await notes.isVisible(), false);
	await page.getByText("Loading objectives…").waitFor({ state: "attached" });
	refresh.release();
	await page.waitForURL(new URL("react*", docs).href);
	await selector.waitFor();
	assert(await selector.evaluate((el) => el === document.activeElement));
	assert.equal(await notes.isVisible(), false);
	await page.keyboard.press(toProject);
	await restored(page, project, "notes", 128);
	delayed.release();
	await notes.waitFor();
	assert.equal(await manual.isVisible(), false);

	await page.route(
		new URL("api", docs).href,
		(route) =>
			route.fulfill({ status: 503, json: { error: "Test connection lost" } }),
		{ times: 1 },
	);
	assert(await selector.evaluate((el) => el === document.activeElement));
	await page.keyboard.press("Control+k");
	await page.getByRole("combobox", { name: /search/i }).fill("Switch to docs");
	await page.getByRole("option", { name: /Switch to docs/i }).waitFor();
	await page.keyboard.press("Enter");
	const retry = page.getByRole("button", { name: /retry/i });
	await retry.waitFor();
	assert.equal(await notes.isVisible(), false);
	assert.equal(await page.locator(".queue-loading").count(), 0);
	await retry.click();
	await manual.waitFor();
	assert(
		await page
			.getByRole("main")
			.evaluate((el) => el === document.activeElement),
	);
	await filter(page, "manual", 76);
	await restored(other, project, "release", 48);
	await page.goBack();
	await restored(page, project, "notes", 128);
	await page.goForward();
	await restored(page, docs, "manual", 76);
	await selector.press(toProject);
	await restored(page, project, "notes", 128);
	await selector.press(toDocs);
	await restored(page, docs, "manual", 76);

	const direct = await context.newPage();
	const registry = Promise.withResolvers<void>();
	await direct.route(
		"**/projects",
		async (route) => {
			await registry.promise;
			await route.continue();
		},
		{ times: 1 },
	);
	await direct.setViewportSize({ width: 390, height: 700 });
	await direct.goto(new URL("react#objective/release", docs).href);
	await direct.getByRole("heading", { name: "Check the manual" }).waitFor();
	await direct.keyboard.press("Control+k");
	await direct
		.getByRole("combobox", { name: /search/i })
		.fill("Switch to project");
	registry.resolve();
	await direct.getByRole("option", { name: /Switch to project/ }).waitFor();
	const navigation = Promise.withResolvers<void>();
	await direct.route(
		new URL("react", project).href,
		async (route) => {
			await navigation.promise;
			await route.continue();
		},
		{ times: 1 },
	);
	await direct.keyboard.press("Enter");
	await direct.waitForFunction(
		() =>
			document.activeElement?.id === "project-select" &&
			document.activeElement.checkVisibility(),
		undefined,
		{ timeout: 1500 },
	);
	navigation.resolve();
	await direct.waitForURL(queue.href);
	await direct.waitForFunction(() => document.activeElement?.id === "menu");
	await direct.locator("#menu").click();
	await direct.getByRole("combobox", { name: "Switch project" }).press(toDocs);
	await direct.waitForURL(new URL("react#objective/release", docs).href);
	await direct.getByRole("heading", { name: "Check the manual" }).waitFor();
	await direct.goto(new URL("#objective/release", project).href);
	await direct.getByRole("heading", { name: "Review release notes" }).waitFor();
	assert.equal(await direct.locator("#rail [data-react]").count(), 0);
	await restored(other, project, "release", 48);
	assert.deepEqual(errors, []);
	await context.close();
	console.log(
		"Verified project switching, delayed responses, retry, tab isolation, history and deep links",
	);
});
