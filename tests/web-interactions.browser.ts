import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Locator } from "playwright";
import { withCompiledWeb } from "./fixtures/compiled-web";
import { isolateBrowserTest } from "./fixtures/isolated-path";

isolateBrowserTest(import.meta.path);
const evidence = process.env.KIROS_SCREENSHOTS;
if (evidence) mkdirSync(evidence, { recursive: true });

async function focused(control: Locator) {
	assert(
		await control.evaluate((el) => el === document.activeElement),
		String(control),
	);
}

for (const reducedMotion of ["no-preference", "reduce"] as const) {
	await withCompiledWeb(async (browser, address) => {
		const page = await browser.newPage({
			reducedMotion,
			recordVideo: evidence
				? { dir: evidence, size: { width: 960, height: 540 } }
				: undefined,
		});
		page.setDefaultTimeout(4500);
		const errors: string[] = [];
		page.on("pageerror", (error) => errors.push(error.message));
		const press = (key: string) => page.keyboard.press(key);
		const capture = async (name: string) => {
			if (evidence) {
				await Bun.sleep(550);
				await page.screenshot({
					path: join(evidence, `${name}-${reducedMotion}.png`),
				});
			}
		};
		let offline = true;
		const pending = Promise.withResolvers<void>();
		await page.route("**/api", async (route) => {
			await pending.promise;
			if (offline && route.request().postDataJSON().method === "web.overview")
				return route.fulfill({
					status: 503,
					json: { error: "Test connection lost" },
				});
			return route.continue();
		});
		await page.goto(new URL("react#all", address).href);
		await page.getByText("Loading objectives…").waitFor({ state: "attached" });
		await capture("loading");
		pending.resolve();
		const retry = page.getByRole("button", { name: /retry/i });
		await retry.waitFor();
		await capture("retry");
		offline = false;
		await retry.click();
		const row = page
			.locator("#rows")
			.getByRole("link", { name: /Review release notes/ });
		await row.waitFor();
		await retry.waitFor({ state: "hidden" });
		await focused(page.getByRole("main"));
		await page.evaluate(async () => {
			await document.fonts.ready;
		});
		const query = page.getByRole("searchbox");
		await query.fill("missing");
		await press("Control+k");
		await focused(query);
		assert.equal(await page.getByRole("dialog").count(), 0);
		await page.getByRole("button", { name: "Clear filters" }).click();
		await row.waitFor();
		assert.equal(await query.inputValue(), "");
		const search = page.locator("#search");
		await search.hover();
		await page.getByRole("tooltip").hover();
		await page.mouse.move(0, 0);
		await page.getByRole("tooltip").waitFor({ state: "hidden" });
		await search.focus();
		await page.getByRole("tooltip").waitFor();
		await press("Escape");
		await page.getByRole("tooltip").waitFor({ state: "hidden" });
		await focused(search);
		await press("j");
		await focused(row);
		await press("Control+k");
		const lookup = page.getByRole("combobox", { name: /search/i });
		await focused(lookup);
		await page.getByRole("option", { name: /Go to Inbox/i }).waitFor();
		await page.waitForFunction(() =>
			Array.from(
				document.querySelectorAll<SVGSVGElement>(
					'#search-results [role="option"] svg',
				),
			).every((icon) => icon.getBBox().width > 0),
		);
		await capture("palette");
		await press("Escape");
		await focused(row);
		await press("Meta+k");
		await lookup.fill("new objective");
		await press("Enter");
		await page.getByRole("heading", { name: "New objective" }).waitFor();
		await page.keyboard.type("j?");
		assert.equal(
			await page.getByRole("heading", { name: "Keyboard shortcuts" }).count(),
			0,
		);
		await press("Escape");
		await focused(row);

		await press("Shift+F10");
		const menu = page.getByRole("menu");
		await menu.waitFor();
		await focused(menu.getByRole("menuitem").first());
		await press("ArrowDown");
		await focused(menu.getByRole("menuitem").nth(1));
		const moving = await menu.evaluate((element) => {
			const style = getComputedStyle(element);
			return (
				style.animationName !== "none" ||
				style.transitionDuration
					.split(",")
					.some((time) => Number.parseFloat(time) > 0)
			);
		});
		assert.equal(moving, reducedMotion === "no-preference");
		await capture("menu");
		await press("Escape");
		await menu.waitFor({ state: "hidden" });
		await focused(row);
		await row.click({ button: "right" });
		await menu.getByRole("menuitem", { name: /open objective/i }).click();
		await page.locator("#objective-actions summary").click();
		const stop = page.getByRole("button", { name: "Stop objective" });
		await stop.click();
		const dialog = page.getByRole("alertdialog");
		await focused(dialog.getByRole("button", { name: "Cancel" }));
		await capture("confirm");
		await press("Escape");
		await focused(stop);
		await stop.click();
		await dialog.getByRole("button", { name: "Stop objective" }).click();
		await page
			.getByRole("status")
			.getByText("Objective stopped.", { exact: true })
			.waitFor();
		await capture("toast");
		await press("Control+k");
		await lookup.fill("inbox");
		await press("Enter");
		await page.waitForURL("**#inbox");
		const added = await page.request.post(new URL("api", address).href, {
			headers: { origin: address.origin },
			data: {
				method: "objective.add",
				params: { id: "check", intent: "Check packages" },
			},
		});
		assert(added.ok(), await added.text());
		await page.goto(new URL("react#all", address).href);
		await page.reload();
		const check = page.getByRole("checkbox", { name: "Select Check packages" });
		const release = page.getByRole("checkbox", {
			name: "Select Review release notes",
		});
		const selectAll = page.getByRole("checkbox", {
			name: "Select all visible objectives",
		});
		await check.check();
		await release.check();
		const bulk = page.getByRole("button", { name: "2 selected" });
		const stopped = page.locator("#group-stopped");
		await stopped.click();
		await page.getByRole("button", { name: "1 selected" }).waitFor();
		await stopped.click();
		await release.check();
		await bulk.click();
		await menu.getByRole("menuitem", { name: "Launch agent (1 of 2)" }).click();
		const launch = page.getByRole("dialog");
		assert.match((await launch.textContent()) ?? "", /Check packages/);
		assert.doesNotMatch(
			(await launch.textContent()) ?? "",
			/Review release notes/,
		);
		await press("Escape");
		await row.click({ button: "right" });
		await menu.waitFor();
		await capture("bulk");
		await menu
			.getByRole("menuitem", { name: "Stop objective (1 of 2)" })
			.click();
		assert.match((await dialog.textContent()) ?? "", /Check packages/);
		assert.doesNotMatch(
			(await dialog.textContent()) ?? "",
			/Review release notes/,
		);
		await press("Escape");
		await release.uncheck();
		await page.getByRole("button", { name: "1 selected" }).waitFor();
		await row.click({ button: "right" });
		assert.equal(await menu.getByText("Launch agent").count(), 0);
		await menu.getByText("Requeue", { exact: true }).click();
		const reason = page.getByRole("textbox", { name: "Reason" });
		await reason.fill("Stopped the wrong objective");
		await capture("requeue");
		await page.getByRole("button", { name: "Requeue", exact: true }).click();
		await page
			.getByText("Objective queued. No agent launched.", { exact: true })
			.waitFor();
		await selectAll.check();
		await bulk.waitFor();
		await query.fill("packages");
		assert.equal(await check.isChecked(), false);
		await query.fill("");
		await release.waitFor();
		await selectAll.check();
		await row.press("Shift+F10");
		await menu.getByText("Delete objective (2 of 2)").click();
		assert.match((await dialog.textContent()) ?? "", /Review release notes/);
		assert.match((await dialog.textContent()) ?? "", /Check packages/);
		await dialog.getByRole("button", { name: "Delete objectives" }).click();
		await row.waitFor({ state: "detached" });
		await check.waitFor({ state: "detached" });
		assert.deepEqual(errors, []);
		const video = page.video();
		await page.close();
		if (evidence && video) {
			await video.saveAs(join(evidence, `${reducedMotion}.webm`));
			await video.delete();
		}
		console.log(
			`Verified React interactions with motion preference ${reducedMotion}`,
		);
	});
}
