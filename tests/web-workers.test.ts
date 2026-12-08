import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { workerAction, workerSessions } from "../src/web-workers";

test("the browser discovers related terminals and rechecks the objective before reading or focusing one", async () => {
	const dir = mkdtempSync(join(tmpdir(), "kiros-web-workers-"));
	const originalPath = process.env.PATH;
	const terminals = [
		{ address: "t3", parent: "t2", state: "live", name: "Verifier" },
		{ address: "t2", parent: "t1", state: "live" },
		{ address: "t1", state: "live", status: "working" },
		{ address: "t4", state: "live", status: "idle" },
		{ address: "t5", state: "live" },
	];
	const objective = {
		owner: { address: "t1", runtime: "codex", token: "objective-token" },
		workers: [{ name: "Tests", provider: "herdr", address: "t4" }],
	};
	const write = (name: string, value: string) =>
		writeFileSync(join(dir, name), value, { mode: 0o755 });
	try {
		write(
			"hc",
			`#!/bin/sh
cd "$(dirname "$0")"
case "$1" in
ls) if [ "$4" = "--label" ]; then cat owned; else cat terminals; fi;;
read) echo "$@" >> invoked; echo '{"text":"<terminal output>"}';;
esac`,
		);
		write(
			"herdr-app",
			`#!/bin/sh
cd "$(dirname "$0")"
case "$1" in
ls) cat desktop;;
do) echo "$@" >> invoked; echo '{"ok":true}';;
esac`,
		);
		write("owned", JSON.stringify({ terminals: [terminals[2]] }));
		write("terminals", JSON.stringify({ terminals }));
		write("desktop", '{"spaces":[]}');
		process.env.PATH = `${dir}:${originalPath}`;
		const list = await workerSessions(objective);
		expect(list.available).toBe(true);
		expect(list.sessions.map((s) => s.key)).toEqual([
			"owner",
			"worker:Tests",
			"terminal:t3",
			"terminal:t2",
		]);
		expect(await workerAction(objective, "terminal:t3", false)).toEqual({
			text: "<terminal output>",
			status: "live",
		});
		await expect(workerAction(objective, "terminal:t5", true)).rejects.toThrow(
			"unavailable",
		);
		await workerAction(objective, "terminal:t3", true);
		write(
			"desktop",
			'{"spaces":[{"tabs":[{"terminals":[{"terminal":"t3"}]}]}]}',
		);
		await workerAction(objective, "terminal:t3", true);
		expect(
			readFileSync(join(dir, "invoked"), "utf8").trim().split("\n"),
		).toEqual([
			"read --json --lines 40 -- t3",
			"do terminal.keep --terminal t3",
			"do pane.focus --terminal t3",
		]);
		write("owned", '{"terminals":[]}');
		await expect(workerAction(objective, "owner", false)).rejects.toThrow(
			"unavailable",
		);
		await expect(workerAction(objective, "terminal:t3", false)).rejects.toThrow(
			"unavailable",
		);
		write("hc", "#!/bin/sh\nexit 1");
		const offline = await workerSessions(objective);
		expect(offline.available).toBe(false);
		expect(offline.sessions.every((s) => !s.terminal)).toBe(true);
	} finally {
		process.env.PATH = originalPath;
		rmSync(dir, { recursive: true, force: true });
	}
});
