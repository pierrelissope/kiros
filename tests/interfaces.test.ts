import { expect, test } from "bun:test";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Kiros } from "../src/core";
import { git } from "../src/project";
import { serve } from "../src/server";

test("the CLI stops an objective and deletes it without discarding local edits", () => {
	const root = mkdtempSync(join(tmpdir(), "kiros-cli-"));
	const entry = resolve(import.meta.dir, "../src/cli.ts");
	const cli = (...args: string[]) =>
		Bun.spawnSync([process.execPath, entry, ...args], { cwd: root });
	try {
		git(root, "init", "-q");
		git(
			root,
			"-c",
			"user.name=Tester",
			"-c",
			"user.email=t@localhost",
			"commit",
			"-qm",
			"base",
			"--allow-empty",
		);
		expect(cli("setup", "--local").exitCode).toBe(0);
		const id = cli("add", "Keep my edits").stdout.toString().split(" ")[0];
		const started = cli("start", id);
		expect(started.exitCode).toBe(0);
		const workspace = started.stdout.toString().match(/^Checkout: (.+)$/m)?.[1];
		if (!workspace) throw Error("Missing checkout in kiros start output.");
		const edit = join(workspace, "in-progress.txt");
		writeFileSync(edit, "unfinished work");
		expect(cli("delete", id).exitCode).toBe(1);
		expect(cli("stop", id).stdout.toString()).toContain(`${id}  stopped`);
		expect(cli("wait", id).exitCode).toBe(1);
		expect(cli("delete", id).stdout.toString()).toContain(
			`Deleted objective ${id}.`,
		);
		expect(cli("list").stdout.toString().trim()).toBe("No objectives yet.");
		expect(cli("show", id).exitCode).toBe(1);
		expect(readFileSync(edit, "utf8")).toBe("unfinished work");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("the skill transport and a frontend share a report, patch and PR artifact", async () => {
	const temp = mkdtempSync(join(tmpdir(), "ki-"));
	const root = join(temp, "r");
	mkdirSync(root);
	git(root, "init", "-q", "-b", "main");
	git(root, "config", "user.name", "Reviewer");
	git(root, "config", "user.email", "kiros@localhost");
	git(root, "commit", "-qm", "init", "--allow-empty");
	const core = new Kiros(root);
	const { server, unix } = serve(core);
	const api = async (method: string, params = {}) => {
		const response = await fetch("http://localhost/api", {
			unix,
			method: "POST",
			body: JSON.stringify({ method, params }),
		});
		if (!response.ok) throw Error(await response.text());
		return response.json();
	};
	const entry = resolve(import.meta.dir, "../src/cli.ts");
	function cli(args: string[], env: Record<string, string> = {}) {
		const child = Bun.spawnSync([process.execPath, entry, ...args], {
			cwd: root,
			env: { ...Bun.env, ...env },
		});
		if (child.exitCode) throw Error(child.stderr.toString());
		return child.stdout.toString();
	}
	try {
		await api("project.configure", {
			practices: {
				delivery: "report",
				checks: [],
				instructions: "Use our tests",
			},
		});
		for (const format of ["report", "pr"]) {
			const row = {
				id: cli([
					"add",
					"Investigate exports",
					...(format === "pr" ? ["pr", "report"] : ["report"]),
				]).split(" ")[0],
			};
			const started = await api("objective.start", { id: row.id });
			if (format === "pr") {
				writeFileSync(join(started.workspace, "out"), "fixed");
				git(started.workspace, "add", "out");
				git(started.workspace, "commit", "-qm", "fix");
			}
			const body =
				"## Why\n\nEmpty exports should work.\n\n## How\n\nReturn an empty result.";
			writeFileSync(join(temp, "review.md"), body);
			if (format === "report")
				await api("objective.finish", { id: row.id, body });
			else {
				const benchmark = join(temp, "benchmark.md");
				writeFileSync(benchmark, "Median export time fell from 5 s to 1 s.");
				expect(() =>
					cli(["finish", row.id, join(temp, "review.md"), "--as", "pr"]),
				).toThrow("Missing requested deliverables: report");
				cli([
					"finish",
					row.id,
					join(temp, "review.md"),
					"--as",
					"pr",
					"--report",
					benchmark,
				]);
				rmSync(benchmark);
				expect(cli(["review", row.id])).toContain("Median export time fell");
			}
			expect(cli(["review", row.id])).toContain(body);
			if (format === "report") {
				expect(cli(["patch", row.id])).toBe("");
				continue;
			}
			git(
				root,
				"remote",
				"add",
				"origin",
				"https://github.com/example/kiros-test.git",
			);
			// Exercise pushes against a bare Git remote and capture the gh adapter request.
			const bare = join(temp, "remote.git");
			git(temp, "init", "--bare", "-q", bare);
			const realGit = Bun.which("git");
			writeFileSync(
				join(temp, "git"),
				'#!/bin/sh\nif [ "$1" = push ]; then shift 2; exec "$TEST_GIT" push "$TEST_REMOTE" "$@"; fi\nexec "$TEST_GIT" "$@"\n',
				{ mode: 0o755 },
			);
			writeFileSync(
				join(temp, "gh"),
				'#!/bin/sh\ncase "$2" in list) echo "[]";; create) cat > "$TEST_BODY"; echo https://github.com/example/kiros-test/pull/1;; *) exit 2;; esac\n',
				{ mode: 0o755 },
			);
			const artifact = join(temp, "pr.md");
			const env = {
				PATH: `${temp}:${Bun.env.PATH}`,
				TEST_GIT: String(realGit),
				TEST_REMOTE: bare,
				TEST_BODY: artifact,
			};
			const url = cli(["publish", row.id], env).trim();
			expect(url).toBe("https://github.com/example/kiros-test/pull/1");
			const result = await api("result.get", { id: row.id });
			expect(git(bare, "rev-parse", `refs/heads/kiros/${row.id}`).trim()).toBe(
				result.head,
			);
			expect(readFileSync(artifact, "utf8")).toContain(result.head);
			expect(readFileSync(artifact, "utf8")).toContain(body);
			expect(readFileSync(artifact, "utf8")).toContain(
				"Median export time fell",
			);
			expect(cli(["review", row.id])).toContain(url);
			expect(result.deliverables).toEqual([
				{ kind: "pr" },
				{
					kind: "report",
					title: "benchmark.md",
					body: "Median export time fell from 5 s to 1 s.",
				},
			]);
			expect(
				(
					await api("objective.finish", {
						id: row.id,
						body,
						deliverables: result.deliverables,
					})
				).number,
			).toBe(result.number);
			writeFileSync(join(started.workspace, "out"), "amended");
			git(started.workspace, "commit", "-qam", "amended", "--amend");
			await api("objective.finish", { id: row.id, body: "Updated review" });
			writeFileSync(
				join(temp, "gh"),
				`#!/bin/sh
case "$2" in list) echo '[{"url":"https://github.com/example/kiros-test/pull/1","isCrossRepository":false}]';; edit) cat > "$TEST_BODY";; *) exit 2;; esac
`,
				{ mode: 0o755 },
			);
			expect(cli(["publish", row.id], env).trim()).toBe(url);
			expect(readFileSync(artifact, "utf8")).toContain("Updated review");
			expect(git(bare, "rev-parse", `refs/heads/kiros/${row.id}`).trim()).toBe(
				git(started.workspace, "rev-parse", "HEAD").trim(),
			);
		}
	} finally {
		await server.stop(true);
		core.close();
		rmSync(temp, { recursive: true, force: true });
	}
});
