import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { isolateBrowserTest } from "./fixtures/isolated-path";

isolateBrowserTest(import.meta.path);
const evidence = process.env.KIROS_SCREENSHOTS;
if (evidence) mkdirSync(evidence, { recursive: true });

const browser = await chromium.launch({ args: ["--disable-partial-raster"] });
const temp = mkdtempSync(join(tmpdir(), "kiros-build-"));
const cwd = join(temp, "project");
const exe = join(temp, "kiros");
const env = {
	PATH: process.env.PATH,
	HOME: temp,
	KIROS_HOME: join(temp, "catalog"),
	XDG_STATE_HOME: join(temp, "state"),
	GIT_CONFIG_NOSYSTEM: "1",
};
let server: ReturnType<typeof Bun.spawn> | undefined;
try {
	mkdirSync(cwd);
	copyFileSync(resolve(import.meta.dir, "../dist/kiros"), exe);
	execFileSync("git", ["init", "-q"], { cwd, env });
	execFileSync(
		"git",
		[
			"-c",
			"user.name=Test",
			"-c",
			"user.email=test@localhost",
			"commit",
			"--allow-empty",
			"-qm",
			"Initial commit",
		],
		{ cwd, env },
	);
	execFileSync(exe, ["add", "Review release notes", "--id", "release"], {
		cwd,
		env,
	});
	const listener = Bun.spawn([exe, "web", "--port", "0"], {
		cwd,
		env,
		stdout: "pipe",
		stderr: "inherit",
	});
	server = listener;
	const reader = listener.stdout.getReader();
	const address = new URL(
		new TextDecoder().decode((await reader.read()).value).trim(),
	);
	reader.releaseLock();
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
		const screenshot = await page.screenshot({
			animations: "disabled",
			path:
				evidence && join(evidence, path === "./" ? "before.png" : "after.png"),
		});
		for (const asset of ["inter.woff2", "icons.svg", "factory.css"])
			assert(
				assets.has(new URL(asset, address).pathname),
				`Missing ${asset} on ${path}`,
			);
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
} finally {
	if (server) {
		server.kill();
		await server.exited;
	}
	await browser.close();
	rmSync(temp, { recursive: true, force: true });
}
