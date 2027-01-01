import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { BrowserContext, Page } from "playwright";
import { withCompiledWeb } from "./fixtures/compiled-web";
import { isolateBrowserTest } from "./fixtures/isolated-path";

isolateBrowserTest(import.meta.path);
const evidence = process.env.KIROS_SCREENSHOTS;
if (evidence) mkdirSync(evidence, { recursive: true });

const narrow = { width: 390, height: 844 };

async function checkDetailKeys(page: Page) {
	const panel = page.locator("#objective-panel");
	await page.locator("#rows").waitFor({ state: "hidden" });
	const close = panel.getByRole("button", { name: "Close details" });
	for (const [keys, target] of [
		[["j"], close],
		[["j"], panel.locator(".back")],
		[["k"], close],
		[["G"], panel.getByText("Worker sessions", { exact: true })],
		[["g", "g"], close],
	] as const) {
		for (const key of keys) await page.keyboard.press(key);
		assert(
			await target.evaluate(
				(el) => el.matches(":focus") && el.checkVisibility(),
			),
			`${keys.join("")} should focus ${target}`,
		);
	}
}

async function checkProjectReturn(
	page: Page,
	address: URL,
	offset: () => Promise<number>,
	delay: boolean,
) {
	await page.keyboard.press("Control+d");
	const saved = await offset();
	assert(saved > 0);
	const release = Promise.withResolvers<void>();
	if (delay) {
		const api = new URL("api", address).href;
		const held = page.waitForRequest(
			(request) =>
				request.url() === api &&
				request.postDataJSON().method === "objective.get",
		);
		await page.route(api, async (route) => {
			if (route.request().postDataJSON().method !== "objective.get")
				return route.continue();
			const response = await route.fetch();
			await release.promise;
			if (!route.request().failure()) await route.fulfill({ response });
		});
		await page.evaluate(() =>
			document.dispatchEvent(new Event("visibilitychange")),
		);
		await held;
	}
	async function switchTo(name: string) {
		await page.locator("#menu").click();
		await page
			.getByRole("combobox", { name: "Switch project" })
			.selectOption({ label: name });
	}
	await switchTo("manual");
	const manual = page.locator("#rows").getByText("Review the manual");
	await manual.waitFor();
	release.resolve();
	await switchTo("project");
	const releaseNotes = page.getByRole("heading", {
		name: "Review release notes",
	});
	await releaseNotes.waitFor();
	assert.equal(await offset(), saved);
	await switchTo("manual");
	await manual.click();
	await page.getByRole("heading", { name: "Review the manual" }).waitFor();
	assert.equal(await offset(), 0);
	await switchTo("project");
	await releaseNotes.waitFor();
	assert.equal(await offset(), saved);
}

async function checkDetailScroll(
	context: BrowserContext,
	address: URL,
	delay: boolean,
) {
	for (const [height, selector] of [
		[540, "#objective-body"],
		[320, "#panel-content"],
	] as const) {
		for (const focus of ["body", "#panel-close"]) {
			const page = await context.newPage();
			await page.setViewportSize({ width: 390, height });
			await page.goto(new URL("react#objective/release", address).href);
			await page.locator("#objective-body").waitFor();
			await page.evaluate(async () => {
				await document.fonts.ready;
			});
			const pane = page.locator(selector);
			const offset = () => pane.evaluate((el) => el.scrollTop);
			assert(await pane.evaluate((el) => el.scrollHeight > el.clientHeight));
			if (focus === "#panel-close") await page.keyboard.press("j");
			assert(
				await page.evaluate(
					(selector) => document.activeElement?.matches(selector),
					focus,
				),
			);
			await page.keyboard.press("Control+d");
			const down = await offset();
			assert(down > 0, `Ctrl+D from ${focus} should scroll ${selector}`);
			await page.keyboard.press("Control+u");
			assert(
				(await offset()) < down,
				`Ctrl+U from ${focus} should scroll ${selector} back up`,
			);
			if (focus === "#panel-close")
				await checkProjectReturn(page, address, offset, delay);
			await page.close();
		}
	}
}

await withCompiledWeb(async (browser, address, register) => {
	const second = register("manual", "Review the manual");
	for (const mode of ["legacy", "no-preference", "reduce"] as const) {
		const legacy = mode === "legacy";
		const context = await browser.newContext({
			viewport: { width: 1440, height: 900 },
			reducedMotion: legacy ? "no-preference" : mode,
		});
		context.setDefaultTimeout(4500);
		const page = await context.newPage();
		const errors: string[] = [];
		page.on("pageerror", (error) => errors.push(error.message));
		let active = false;
		let pending: Promise<void> | undefined;
		await page.route("**/api", async (route) => {
			const { method } = route.request().postDataJSON();
			if (method !== "web.overview" && method !== "objective.get")
				return route.continue();
			const response = await route.fetch();
			const json = await response.json();
			const edge = { id: "build", when: "done" };
			const steps = [
				{ id: "check", title: "Check links", state: active ? "done" : "ready" },
				{
					id: "edit",
					title: "Edit release notes",
					state: active ? "running" : "blocked",
				},
			].map((step) => ({ ...step, decisions: [], waitingFor: [] }));
			const child = {
				gate: { open: true, reasons: [], waitsFor: [edge], proofs: [edge] },
				status: active ? "active" : "queued",
				phase: active ? "executing" : "queued",
			};
			if (method === "objective.get") {
				Object.assign(json, child, { plan: { steps } });
				await pending;
			} else {
				const [release] = json.objectives;
				json.objectives = [
					{
						...release,
						id: "build",
						title: "Build the package",
						status: "done",
						phase: "done",
					},
					{
						...release,
						...child,
						steps,
						progress: { done: Number(active), total: 2 },
						ownerRuntime: active ? "codex" : null,
					},
					{
						...release,
						id: "smoke",
						title: "Test installation",
						status: "active",
						phase: "executing",
						ownerRuntime: "codex",
						steps: [{ title: "Check startup", state: "running" }],
						progress: { done: 0, total: 1 },
					},
				];
				json.requests = [{ id: "release-plan", text: "Prepare the release" }];
				json.plans = [
					{
						id: "release-plan",
						request: "release-plan",
						title: "Prepare the release",
						assignments: ["build", "release", "smoke"].map((key) => ({
							key,
							objective: key,
						})),
						superseded: [],
						proposed: [],
					},
				];
			}
			await route.fulfill({ response, json });
		});
		const capture = async (name: string) => {
			if (!evidence) return;
			await page.evaluate(async () => {
				await document.fonts.ready;
			});
			await page.screenshot({
				path: join(evidence, `${name}.png`),
				animations: "disabled",
			});
		};
		await page.goto(new URL(legacy ? "./#all" : "react#all", address).href);
		const branch = page.getByRole("button", {
			name: /Sub-objectives of Prepare/,
		});
		await branch.click();
		const row = page.locator('#rows a[href="#objective/release"]');
		await row.waitFor();
		if (!legacy) {
			const child = page.getByRole("checkbox", {
				name: "Select Review release notes",
			});
			await child.check();
			await page.getByRole("button", { name: "1 selected" }).waitFor();
			await branch.click();
			await child.waitFor({ state: "hidden" });
			assert.equal(
				await page.getByRole("button", { name: "1 selected" }).count(),
				0,
			);
			await branch.click();
			assert.equal(await child.isChecked(), false);
		}
		await capture(legacy ? "before-queue" : "after-queue");
		await page.keyboard.press("j");
		await page.keyboard.press("j");
		await page.keyboard.press("j");
		assert(await row.evaluate((el) => el.matches(":focus")));
		await page.keyboard.press("Enter");
		await page
			.locator(".prerequisite")
			.getByRole("link", { name: "Build the package", exact: true })
			.waitFor();
		await capture(legacy ? "before" : "after");
		if (legacy) {
			await context.close();
			assert.deepEqual(errors, []);
			continue;
		}
		const panel = page.locator("#objective-panel");
		const separator = panel.getByRole("separator", {
			name: "Resize objective details",
		});
		const width = () => panel.evaluate((el) => el.clientWidth);
		const initial = await width();
		await separator.press("ArrowLeft");
		const expanded = await width();
		assert(expanded > initial);
		const handle = await separator.boundingBox();
		assert(handle);
		await page.mouse.move(
			handle.x + handle.width / 2,
			handle.y + handle.height / 2,
		);
		await page.mouse.down();
		await page.mouse.move(handle.x - 50, handle.y + handle.height / 2);
		await page.mouse.up();
		const resized = await width();
		assert(resized > expanded);
		assert.equal(await row.getAttribute("aria-current"), "page");
		assert.equal(await row.locator(".agent[data-active]").count(), 0);
		const sibling = page.locator('#rows a[href="#objective/build"]');
		const retained = await sibling.elementHandle();
		const refresh = () =>
			page.evaluate(() => {
				document.dispatchEvent(new Event("visibilitychange"));
			});
		const release = Promise.withResolvers<void>();
		pending = release.promise;
		active = true;
		const requested = page.waitForRequest(
			(request) =>
				request.url().endsWith("/api") &&
				request.postDataJSON().method === "objective.get",
		);
		await refresh();
		await requested;
		await panel.getByRole("button", { name: "Add context" }).click();
		const editor = page.getByRole("textbox", {
			name: "Context for the agents",
		});
		await editor.fill("Verify the changelog");
		await editor.press("End");
		await editor.press("Shift+ArrowLeft");
		release.resolve();
		await row.getByText("Edit release notes").waitFor({ state: "attached" });
		const flashes = await row
			.locator(".signal, .mini")
			.evaluateAll((cells) =>
				cells.map((cell) => cell.getAnimations().length > 0),
			);
		assert.deepEqual(
			flashes,
			mode === "reduce" ? [false, false] : [true, true],
		);
		assert.equal(
			await sibling.evaluate(
				(el) => el.getAnimations({ subtree: true }).length,
			),
			0,
		);
		assert.equal(await row.locator(".mini").textContent(), "1/2");
		assert.equal(await row.locator(".agent[data-active]").count(), 1);
		assert.equal(await row.getAttribute("aria-current"), "page");
		assert(await retained.evaluate((el) => el.isConnected));
		assert(await editor.evaluate((el) => el.matches(":focus")));
		assert.equal(await editor.textContent(), "Verify the changelog");
		assert.equal(await page.evaluate(() => getSelection()?.toString()), "g");
		await page.keyboard.press("Escape");
		await editor.waitFor({ state: "hidden" });
		assert.equal(await width(), resized);
		await capture(`${mode}-active`);
		await separator.focus();
		const animations = await row.evaluateHandle((el) =>
			el.getAnimations({ subtree: true }),
		);
		const detail = page.waitForResponse(
			(response) =>
				response.url().endsWith("/api") &&
				response.request().postDataJSON().method === "objective.get",
		);
		await refresh();
		await (await detail).finished();
		await page.evaluate(async () => {
			await new Promise(requestAnimationFrame);
			await new Promise(requestAnimationFrame);
		});
		assert(
			await row.evaluate(
				(el, previous) =>
					el
						.getAnimations({ subtree: true })
						.every((animation) => previous.includes(animation)),
				animations,
			),
		);
		assert(await separator.evaluate((el) => el.matches(":focus")));
		assert(await retained.evaluate((el) => el.isConnected));
		await page.keyboard.press("Escape");
		await panel.waitFor({ state: "detached" });
		assert(await row.evaluate((el) => el.matches(":focus")));
		await page.keyboard.press("Enter");
		await panel.locator(".prerequisite").waitFor();
		assert(await row.evaluate((el) => el.matches(":focus")));
		await page.setViewportSize(narrow);
		await checkDetailKeys(page);
		await page.reload();
		await panel.locator(".prerequisite").waitFor();
		await checkDetailKeys(page);
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.waitForFunction(
			(expected) =>
				document.getElementById("objective-panel")?.clientWidth === expected,
			resized,
		);
		await checkDetailScroll(context, address, mode === "no-preference");
		const other = await context.newPage();
		await other.setViewportSize(narrow);
		await other.goto(new URL("react#objective/release", second).href);
		await other.getByRole("heading", { name: "Review the manual" }).waitFor();
		await checkDetailKeys(other);
		await other.setViewportSize({ width: 1440, height: 900 });
		await other.waitForFunction(
			(expected) =>
				document.getElementById("objective-panel")?.clientWidth === expected,
			initial,
		);
		await other.keyboard.press("Control+k");
		await other.getByRole("option", { name: /Open legacy interface/ }).click();
		await other.waitForURL(new URL("#objective/release", second).href);
		await other.getByRole("heading", { name: "Review the manual" }).waitFor();
		assert.equal(await other.locator("#rail [data-react]").count(), 0);
		await other.close();
		await page.setViewportSize(narrow);
		await separator.waitFor({ state: "hidden" });
		await panel.evaluate(async (el) => {
			await Promise.all(
				el.getAnimations().map((animation) => animation.finished),
			);
		});
		assert(
			await panel.evaluate(
				(el) => el.getBoundingClientRect().right <= innerWidth,
			),
		);
		await capture(`${mode}-mobile`);
		await page.getByRole("button", { name: "Close details" }).click();
		await panel.waitFor({ state: "detached" });
		await row.waitFor();
		assert.deepEqual(errors, []);
		await context.close();
		console.log("Verified live Objectives with motion preference", mode);
	}
});
