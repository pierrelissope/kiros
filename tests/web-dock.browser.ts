import assert from "node:assert/strict";
import { withCompiledWeb } from "./fixtures/compiled-web";
import { isolateBrowserTest } from "./fixtures/isolated-path";

isolateBrowserTest(import.meta.path);

await withCompiledWeb(async (browser, address, register) => {
	const docs = register("docs", "Edit the handbook");
	const context = await browser.newContext();
	const page = await context.newPage();
	page.setDefaultTimeout(5000);
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	const first = new URL("react", address);
	const second = new URL("react", docs);
	let pending = 2;
	await page.route(
		new RegExp(`${address.pathname}(?:legacy/)?api$`),
		async (route) => {
			if (route.request().postDataJSON().method !== "web.overview")
				return route.continue();
			const response = await route.fetch();
			const json = await response.json();
			json.items = [
				...Array.from({ length: pending }, (_, i) => ({
					kind: "decision",
					ref: `question-${i}`,
				})),
				{ kind: "decision", answer: "done" },
				{ kind: "improvement" },
			];
			await route.fulfill({ response, json });
		},
	);
	await context.addInitScript(() => {
		if (location.pathname.endsWith("/legacy/")) {
			Object.defineProperties(navigator, {
				setAppBadge: { value: undefined },
				clearAppBadge: { value: undefined },
			});
			return;
		}
		Object.defineProperties(navigator, {
			setAppBadge: {
				value: async (n: number) => localStorage.setItem("badge", String(n)),
			},
			clearAppBadge: {
				value: async () => localStorage.setItem("badge", "clear"),
			},
		});
	});
	async function check(count: number, badge = count) {
		await page.waitForFunction(
			(n) =>
				document.querySelector('#nav a[href="#inbox"] small')?.textContent ===
				String(n),
			count,
		);
		assert.equal(
			await page.evaluate(() => localStorage.getItem("badge")),
			badge ? String(badge) : "clear",
		);
	}
	await page.goto(new URL("/launch", address).href);
	await page.getByRole("heading", { name: "Kiros projects" }).waitFor();
	await page.clock.install();
	await page.goto(first.href);
	await check(2);
	async function blurProject() {
		await page.evaluate(() => {
			Object.defineProperty(document, "hasFocus", {
				configurable: true,
				value: () => false,
			});
			window.dispatchEvent(new Event("blur"));
		});
	}
	async function refreshWhileAway(count: number, badge = count) {
		pending = count;
		await page.clock.fastForward(6000);
		await check(count, badge);
	}
	await blurProject();
	await refreshWhileAway(0);
	await refreshWhileAway(2);
	await page.evaluate(() => {
		Object.defineProperty(document, "hidden", {
			configurable: true,
			value: true,
		});
	});
	pending = 4;
	await page.clock.fastForward(6000);
	await page.waitForFunction(() => localStorage.getItem("badge") === "4");
	await page.evaluate(() => Reflect.deleteProperty(document, "hidden"));
	const other = await context.newPage();
	await other.goto(second.href);
	await other.getByText("Edit the handbook", { exact: true }).waitFor();
	assert.equal(
		await page.evaluate(() => localStorage.getItem("badge")),
		"clear",
	);
	await refreshWhileAway(3, 0);
	async function refocusProject() {
		await page.bringToFront();
		await page.evaluate(() => {
			Reflect.deleteProperty(document, "hasFocus");
			window.dispatchEvent(new Event("focus"));
		});
	}
	await refocusProject();
	await check(3);
	await blurProject();
	await other.bringToFront();
	await other.goto(address.origin);
	await other.getByRole("heading", { name: "Kiros projects" }).waitFor();
	await refreshWhileAway(1, 0);
	await other.close();
	await refocusProject();
	await check(1);
	const session = await context.newCDPSession(page);
	const parsed = await session.send("Page.getAppManifest");
	assert.deepEqual(parsed.errors, []);
	const manifestLink = page.locator('link[rel="manifest"]');
	const href = await manifestLink.evaluate(
		(link: HTMLLinkElement) => link.href,
	);
	assert.equal(new URL(href).origin, address.origin);
	const response = await page.request.get(href);
	assert.match(
		response.headers()["content-type"],
		/application\/manifest\+json/,
	);
	const manifest = await response.json();
	assert.equal(manifest.id, "/");
	assert.equal(manifest.scope, "/");
	assert.equal(manifest.display, "standalone");
	assert.equal(manifest.name, "Kiros");
	const launch = new URL(manifest.start_url, href);
	assert.equal(launch.href, new URL("/launch", address).href);
	for (const size of [192, 512]) {
		const icon = manifest.icons.find(
			(i: { sizes: string }) => i.sizes === `${size}x${size}`,
		);
		const url = new URL(icon.src, href);
		assert.equal(url.origin, address.origin);
		assert.deepEqual(
			await page.evaluate(async (src) => {
				const image = new Image();
				image.src = src;
				await image.decode();
				return [image.naturalWidth, image.naturalHeight];
			}, url.href),
			[size, size],
		);
	}
	pending = 0;
	await page.keyboard.press("j");
	await page.keyboard.press("Enter");
	await page.waitForURL(/#objective/);
	await check(0);
	pending = 1;
	await page.goBack();
	await check(1);
	await page
		.getByRole("combobox", { name: "Switch project" })
		.selectOption(second.pathname);
	await page.getByText("Edit the handbook", { exact: true }).waitFor();
	await check(0);
	assert.equal(
		await manifestLink.evaluate((link: HTMLLinkElement) => link.href),
		href,
	);
	await page.goto(launch.href);
	await page.waitForURL(second.href);
	await page.getByText("Edit the handbook", { exact: true }).waitFor();
	assert.equal(
		await page.getByText("Review release notes", { exact: true }).count(),
		0,
	);
	await page.evaluate(() =>
		localStorage.setItem("kiros:last-project", "/p/missing/react"),
	);
	await page.goto(launch.href);
	await page.getByRole("heading", { name: "Project unavailable" }).waitFor();
	await page.getByRole("link", { name: "docs" }).click();
	await page.getByText("Edit the handbook", { exact: true }).waitFor();

	await page.goto(new URL("legacy/", address).href);
	await page.getByText("Review release notes", { exact: true }).waitFor();
	assert.equal(
		await page.locator('#nav a[href="#inbox"] small').textContent(),
		"1",
	);
	pending = 0;
	await page.keyboard.press("j");
	await page.keyboard.press("Enter");
	await page.waitForURL(/#objective/);
	await page.waitForFunction(
		() =>
			document.querySelector('#nav a[href="#inbox"] small')?.textContent ===
			"0",
	);
	assert.deepEqual(errors, []);
	console.log(
		"Verified local install metadata, launch, recovery, keyboard navigation and simulated badges",
	);
});
