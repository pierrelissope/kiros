import assert from "node:assert/strict";
import type { Locator } from "playwright";
import { withCompiledWeb } from "./fixtures/compiled-web";
import { isolateBrowserTest } from "./fixtures/isolated-path";

isolateBrowserTest(import.meta.path);

async function focused(control: Locator) {
	assert(await control.evaluate((el) => el.matches(":focus")), String(control));
}

await withCompiledWeb(
	async (browser, project, register) => {
		const docs = register("docs", "Edit the handbook");
		assert.equal(project.origin, docs.origin);
		assert.notEqual(project.pathname, docs.pathname);
		const question = "Which release should we review?";
		const seed = await browser.newContext();
		const hold = await seed.request.post(new URL("api", project).href, {
			headers: { origin: project.origin },
			data: {
				method: "web.waitForInput",
				params: { id: "release", key: "version", text: question },
			},
		});
		assert(hold.ok(), await hold.text());
		await seed.close();
		for (const [reducedMotion, shortcut] of [
			["no-preference", "Control+k"],
			["reduce", "Meta+k"],
		] as const) {
			const page = await browser.newPage({ reducedMotion });
			page.setDefaultTimeout(5000);
			const errors: string[] = [];
			page.on("pageerror", (error) => errors.push(error.message));
			await page.addInitScript(() => {
				Object.defineProperties(navigator, {
					setAppBadge: { value: undefined },
					clearAppBadge: { value: undefined },
				});
			});

			const inbox = page.locator('#nav a[href="#inbox"] small');
			const notes = page.getByText("Review release notes", { exact: true });
			const handbook = page
				.locator("#rows")
				.getByRole("link", { name: /Edit the handbook/ });
			const press = (key: string) => page.keyboard.press(key);
			await page.goto(new URL("react#all", project).href);
			await notes.waitFor();
			assert.equal(await inbox.textContent(), "1");
			await press(shortcut);
			const query = page.getByRole("combobox", { name: /search/i });
			await focused(query);
			await query.fill("Switch to docs");
			await page.getByRole("option", { name: /Switch to docs/i }).waitFor();
			await press("Enter");
			await handbook.waitFor();
			await focused(page.getByRole("combobox", { name: "Switch project" }));
			await press("Tab");
			assert.equal(await inbox.textContent(), "0");
			assert.equal(await notes.count(), 0);
			await press("j");
			await focused(handbook);
			await press("Enter");
			await page.waitForURL(new URL("react#objective/release", docs).href);
			const detail = page.getByRole("heading", { name: "Edit the handbook" });
			await detail.waitFor();
			await focused(handbook);
			assert.equal(await page.getByText(question).count(), 0);
			await press("Escape");
			await detail.waitFor({ state: "hidden" });
			await focused(handbook);

			const manifest = await page
				.locator('link[rel="manifest"]')
				.evaluate((link: HTMLLinkElement) => link.href);
			const { start_url } = await (await page.request.get(manifest)).json();
			const launch = new URL(start_url, manifest);
			assert.equal(launch.origin, project.origin);
			await page.goto(launch.href);
			await page.waitForURL(new URL("react", docs).href);
			await handbook.waitFor();
			assert.equal(await inbox.textContent(), "0");
			assert.equal(await notes.count(), 0);
			await press(shortcut);
			await query.fill("Open legacy interface");
			await page
				.getByRole("option", { name: /Open legacy interface/ })
				.waitFor();
			await press("Enter");
			await page.waitForURL(docs.href);
			await handbook.waitFor();
			assert.equal(await inbox.textContent(), "0");

			await page.goto(new URL("legacy/#all", project).href);
			await notes.waitFor();
			assert.equal(await inbox.textContent(), "1");
			assert.equal(await handbook.count(), 0);
			await inbox.click();
			await page.getByText(question).first().waitFor();
			assert.deepEqual(errors, []);
			await page.close();
			console.log(
				`Verified keyboard switching, details, relaunch and legacy inbox with ${reducedMotion}`,
			);
		}
	},
	{ build: true },
);
