import assert from "node:assert/strict";
import { join } from "node:path";
import { withCompiledWeb } from "./fixtures/compiled-web";
import { isolateBrowserTest } from "./fixtures/isolated-path";

isolateBrowserTest(import.meta.path);
await withCompiledWeb(
	async (browser, address) => {
		const page = await browser.newPage({ reducedMotion: "reduce" });
		page.setDefaultTimeout(4500);
		const errors: string[] = [];
		page.on("pageerror", (error) => errors.push(error.message));
		const loading = page.getByRole("status").filter({ hasText: "Loading" });
		let held = "web.overview";
		let gate = Promise.withResolvers<boolean>();
		await page.route("**/api", async (route) => {
			if (
				(held === "all" || route.request().postDataJSON().method === held) &&
				!(await gate.promise)
			)
				return route.fulfill({
					status: 503,
					json: { error: "Test unavailable" },
				});
			return route.continue();
		});
		const hold = (method: string) => {
			held = method;
			gate = Promise.withResolvers<boolean>();
		};
		async function pending(label: string) {
			await loading.filter({ hasText: label }).waitFor();
			assert((await loading.boundingBox())?.height);
		}
		const settled = () => loading.waitFor({ state: "detached" });
		await page.goto(new URL("react#done", address).href);
		await pending("Loading objectives");
		gate.resolve(true);
		await page.getByText("No objectives match this view.").waitFor();
		await settled();
		await page.goto(new URL("react#all", address).href);
		const row = page
			.locator("#rows")
			.getByRole("link", { name: /Review release notes/ });
		await row.waitFor();
		hold("objective.get");
		await row.click();
		await pending("Loading objective");
		if (process.env.KIROS_SCREENSHOTS)
			await page.screenshot({
				path: join(process.env.KIROS_SCREENSHOTS, "loading.png"),
			});
		gate.resolve(false);
		await page.getByText(/This objective is unavailable/).waitFor();
		await settled();
		assert(await row.isVisible());
		held = "";
		await page.getByRole("button", { name: /retry/i }).click();
		await page.getByRole("heading", { name: "Review release notes" }).waitFor();
		await settled();
		hold("objective.get");
		await page.reload();
		await pending("Loading objective…");
		gate.resolve(true);
		await page.getByRole("heading", { name: "Review release notes" }).waitFor();
		await settled();
		hold("web.projectRules");
		await page.goto(new URL("react#settings", address).href);
		await pending("Loading project rules");
		gate.resolve(false);
		await page
			.getByRole("alert")
			.filter({ hasText: "Test unavailable" })
			.waitFor();
		await settled();
		hold("web.overview");
		await page.goto(new URL("react#inbox", address).href);
		await page.reload();
		await pending("Loading Inbox");
		gate.resolve(true);
		await page.getByText("No decisions are blocking work.").waitFor();
		await settled();
		hold("web.overview");
		await page.goto(new URL("#all", address).href);
		await pending("Loading objectives");
		gate.resolve(true);
		await row.waitFor();
		await settled();
		hold("all");
		await page.goto(new URL("read?objective=release&number=1", address).href);
		await pending("Loading review");
		gate.resolve(false);
		await settled();
		await page.getByText("Test unavailable").waitFor();
		assert.deepEqual(errors, []);
	},
	{ build: true },
);
