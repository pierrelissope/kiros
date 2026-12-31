import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type Browser, chromium } from "playwright";

export async function withCompiledWeb(
	run: (browser: Browser, address: URL) => Promise<void>,
) {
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
		copyFileSync(resolve(import.meta.dir, "../../dist/kiros"), exe);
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
		await run(browser, address);
	} finally {
		if (server) {
			server.kill();
			await server.exited;
		}
		await browser.close();
		rmSync(temp, { recursive: true, force: true });
	}
}
