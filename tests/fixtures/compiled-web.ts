import { execFileSync } from "node:child_process";
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type Browser, chromium } from "playwright";

export async function withCompiledWeb(
	run: (
		browser: Browser,
		address: URL,
		register: (name: string, title: string) => URL,
	) => Promise<void>,
	{
		build = false,
		setup = [],
	}: { build?: boolean; setup?: { method: string; params: object }[] } = {},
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
	function seed(cwd: string, title: string) {
		mkdirSync(cwd);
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
		execFileSync(exe, ["add", title, "--id", "release"], {
			cwd,
			env,
		});
	}
	try {
		const dist = resolve(import.meta.dir, "../../dist/kiros");
		if (build || !existsSync(dist)) {
			execFileSync(process.execPath, ["src/build.ts", exe], {
				cwd: resolve(import.meta.dir, "../.."),
				env,
				stdio: "inherit",
			});
		} else copyFileSync(dist, exe);
		seed(cwd, "Review release notes");
		for (const request of setup)
			execFileSync(exe, ["api"], { cwd, env, input: JSON.stringify(request) });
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
		await run(browser, address, (name, title) => {
			const root = join(temp, name);
			seed(root, title);
			const url = execFileSync(exe, ["web", "--port", address.port], {
				cwd: root,
				env,
				timeout: 5000,
				encoding: "utf8",
			});
			return new URL(url.trim());
		});
	} finally {
		if (server) {
			server.kill();
			await server.exited;
		}
		await browser.close();
		rmSync(temp, { recursive: true, force: true });
	}
}
