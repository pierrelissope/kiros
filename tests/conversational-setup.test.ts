import { expect, test } from "bun:test";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { plainLanguage } from "../src/writing";

test("the guided setup can inspect, configure and revisit a project through the installed entry points", () => {
	const temp = mkdtempSync(join(tmpdir(), "kiros-guided-setup-"));
	const root = join(temp, "project");
	const clean = join(temp, "check");
	const home = join(temp, "home");
	const cli = resolve(import.meta.dir, "../src/cli.ts");
	const env = {
		PATH: process.env.PATH,
		HOME: home,
		KIROS_SKILL_HOME: home,
		XDG_STATE_HOME: join(home, "state"),
		GIT_CONFIG_NOSYSTEM: "1",
	};
	const run = (cwd: string, args: string[], input?: string) => {
		const result = Bun.spawnSync(args, {
			cwd,
			env,
			stdin: input === undefined ? "ignore" : Buffer.from(input),
		});
		if (result.exitCode !== 0) throw Error(result.stderr.toString());
		return result.stdout.toString().trim();
	};
	const api = (method: string, params = {}) =>
		JSON.parse(
			run(
				root,
				[process.execPath, cli, "api"],
				JSON.stringify({ method, params }),
			),
		);
	try {
		mkdirSync(root);
		mkdirSync(home);
		run(root, ["git", "init", "-q"]);
		writeFileSync(join(root, "README.md"), "# Local fixture\n");
		writeFileSync(
			join(root, "package.json"),
			JSON.stringify({ scripts: { test: "printf 'fixture passed\\n'" } }),
		);
		writeFileSync(
			join(root, "bun.lock"),
			'{"lockfileVersion":1,"configVersion":1,"workspaces":{"":{}},"packages":{}}\n',
		);
		run(root, ["git", "add", "."]);
		run(root, [
			"git",
			"-c",
			"user.name=Tester",
			"-c",
			"user.email=t@localhost",
			"commit",
			"-qm",
			"Fixture",
		]);

		const installed = run(root, [process.execPath, cli, "install-skills"]);
		const skill = run(root, [process.execPath, cli, "skill", "kiros"]);
		expect(readFileSync(skill, "utf8")).toContain(plainLanguage);
		for (const runtime of [".agents", ".claude"]) {
			const path = join(home, runtime, "skills/kiros/SKILL.md");
			expect(installed.split("\n")).toContain(path);
			expect(readFileSync(path, "utf8")).toBe(readFileSync(skill, "utf8"));
		}

		const before = api("project.inspect");
		expect(before).toMatchObject({
			configured: false,
			practices: { checks: ["bun run test"] },
		});
		expect(existsSync(join(root, ".kiros"))).toBe(false);
		run(root, ["git", "worktree", "add", "--detach", clean, "HEAD"]);
		expect(run(clean, ["git", "status", "--porcelain"])).toBe("");
		expect(run(clean, [process.execPath, "run", "test"])).toBe(
			"fixture passed",
		);
		run(root, ["git", "worktree", "remove", clean]);

		const practices = {
			checks: ["bun run test"],
			instructions: "Use the checked-in fixture.",
			autoDecide: ["workflow"],
		};
		const configured = api("project.configure", {
			practices,
			storage: "local",
		});
		expect(configured).toMatchObject({
			configured: true,
			memory: ".kiros/README.md",
			practices,
			storage: "local",
		});
		const memory = join(root, configured.memory);
		expect(readFileSync(memory, "utf8")).toContain("[README.md](../README.md)");
		const index = "# Project memory\n\n- [Local fixture](../README.md)\n";
		writeFileSync(memory, index);
		api("project.privatePractice.add", { text: "My local preference" });
		const current = api("project.inspect");
		expect(current).toMatchObject({
			configured: true,
			practices,
			storage: "local",
			privateGuidance: ["My local preference"],
		});
		const factory = readFileSync(current.file, "utf8");
		expect(
			api("project.configure", {
				practices: current.practices,
				previous: current.practices,
			}),
		).toMatchObject({ practices, storage: "local" });
		expect(readFileSync(current.file, "utf8")).toBe(factory);
		expect(readFileSync(memory, "utf8")).toBe(index);
		expect(
			run(root, ["git", "status", "--porcelain", "--untracked-files=all"]),
		).toBe("");
		const next = {
			...current.practices,
			instructions: "Use the local fixture.",
		};
		expect(
			api("project.configure", {
				practices: next,
				previous: current.practices,
			}),
		).toMatchObject({ practices: next, storage: "local" });
		expect(readFileSync(memory, "utf8")).toBe(index);
		expect(api("project.inspect").privateGuidance).toEqual([
			"My local preference",
		]);
		expect(run(root, [process.execPath, cli, "list"])).toBe(
			"No objectives yet.",
		);
	} finally {
		rmSync(temp, { recursive: true, force: true });
	}
});
