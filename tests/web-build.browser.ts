import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { withCompiledWeb } from "./fixtures/compiled-web";
import { isolateBrowserTest } from "./fixtures/isolated-path";

isolateBrowserTest(import.meta.path);
const evidence = process.env.KIROS_SCREENSHOTS;
if (evidence) mkdirSync(evidence, { recursive: true });

await withCompiledWeb(async (browser, address) => {
	let before: Buffer | undefined;
	for (const path of ["./", "react"]) {
		const page = await browser.newPage();
		const errors: string[] = [];
		const assets = new Set<string>();
		page.on("pageerror", (error) => errors.push(error.message));
		page.on("response", (response) => {
			if (!response.ok()) errors.push(`${response.status()} ${response.url()}`);
			assets.add(new URL(response.url()).pathname);
		});
		await page.route("**/*", (route) => {
			const url = route.request().url();
			if (new URL(url).origin === address.origin) return route.continue();
			errors.push(`External request to ${url}`);
			return route.abort();
		});
		await page.goto(new URL(`${path}#all`, address).href);
		const row = page
			.locator("#rows")
			.getByRole("link", { name: /Review release notes/ });
		await row.waitFor();
		assert.equal(
			(await page.locator("#rail [data-react]").count()) > 0,
			path === "react",
		);
		await page.evaluate(async () => {
			await document.fonts.ready;
		});
		const selection = page.getByRole("checkbox", { name: /^Select / });
		assert.equal(await selection.count(), path === "react" ? 2 : 0);
		for (const box of await selection.all()) assert(await box.isVisible());
		const screenshot = await page.screenshot({
			style: `
				.selection-controls input, .selectable-objective input { display: none; }
				#objective-queue .columns { padding-inline-start: 24px; }
			`,
			animations: "disabled",
			path:
				evidence && join(evidence, path === "./" ? "before.png" : "after.png"),
		});
		for (const asset of ["inter.woff2", "icons.svg", "factory.css"])
			assert(assets.has(`/${asset}`), `Missing ${asset} on ${path}`);
		assert.equal(
			assets.has(new URL("react.js", address).pathname),
			path === "react",
		);
		await page.keyboard.press("j");
		assert(await row.evaluate((el) => el === document.activeElement));
		await page.keyboard.press("?");
		await page.getByRole("heading", { name: "Keyboard shortcuts" }).waitFor();
		await page.keyboard.press("Escape");
		assert(await row.evaluate((el) => el === document.activeElement));
		assert.deepEqual(errors, []);
		if (before)
			assert(screenshot.equals(before), "React and legacy views differ");
		else before = screenshot;
		await page.close();
		console.log(`Verified ${path} with local assets and keyboard shortcuts`);
	}
});
