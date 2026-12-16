// Some subprocesses resolve names against the PATH inherited at startup.
// Restrict it before loading a browser scenario, even when run directly.
export function isolateBrowserTest(script: string) {
	const path = "/usr/bin:/bin";
	if (process.env.PATH !== path) {
		const run = Bun.spawnSync(
			[process.execPath, script, ...process.argv.slice(2)],
			{
				env: { ...process.env, PATH: path },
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
