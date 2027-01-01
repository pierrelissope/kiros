import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

function installedBrowserCache() {
	if (process.env.PLAYWRIGHT_BROWSERS_PATH || process.env.XDG_CACHE_HOME)
		return;
	const cache = process.platform === "darwin" ? "Library/Caches" : ".cache";
	if (existsSync(join(homedir(), cache, "ms-playwright"))) return;
	const home = execFileSync(
		process.execPath,
		["-p", "require('node:os').homedir()"],
		{
			env: { PATH: "/usr/bin:/bin" },
			encoding: "utf8",
		},
	).trim();
	const directory = join(home, cache, "ms-playwright");
	if (existsSync(directory)) return directory;
}

// Some subprocesses resolve names against the PATH inherited at startup.
// Restrict it before loading a browser scenario, even when run directly.
export function isolateBrowserTest(script: string) {
	const path = "/usr/bin:/bin";
	const cache = installedBrowserCache();
	if (process.env.PATH !== path || cache) {
		const env: NodeJS.ProcessEnv = { ...process.env, PATH: path };
		if (cache) env.PLAYWRIGHT_BROWSERS_PATH = cache;
		const run = Bun.spawnSync(
			[process.execPath, script, ...process.argv.slice(2)],
			{
				env,
				stdout: "inherit",
				stderr: "inherit",
				stdin: "ignore",
			},
		);
		process.exit(run.exitCode ?? 1);
	}
	for (const program of ["hc", "codex", "claude"]) {
		if (Bun.which(program))
			throw Error(`Refusing a live ${program} in browser tests.`);
	}
	delete process.env.HC_TERMINAL_ID;
	delete process.env.CODEX_THREAD_ID;
}
