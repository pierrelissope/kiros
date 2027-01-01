import { expect, test } from "bun:test";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const cli = resolve(import.meta.dir, "../src/cli.ts");
const guide = "playbooks/bug-fix.md";
const relativeGuide = `.kiros/${guide}`;

function fixture() {
	const temp = realpathSync(mkdtempSync(join(tmpdir(), "kiros-playbooks-")));
	const root = join(temp, "project");
	const env = {
		PATH: process.env.PATH,
		HOME: temp,
		KIROS_HOME: join(temp, "catalog"),
		XDG_STATE_HOME: join(temp, "state"),
		GIT_CONFIG_NOSYSTEM: "1",
	};
	const spawn = (cmd: string[], cwd = root) => Bun.spawnSync(cmd, { env, cwd });
	const run = (cmd: string[], cwd = root) => {
		const result = spawn(cmd, cwd);
		if (result.exitCode !== 0) throw Error(result.stderr.toString());
		return result.stdout.toString().trim();
	};
	const command = (...args: string[]) => [process.execPath, cli, ...args];
	const kiros = (...args: string[]) => run(command(...args));
	mkdirSync(root);
	run(["git", "init", "-q"]);
	return { temp, root, env, run, spawn, command, kiros };
}

test("Kiros and a plain Git clone use the same bug-fix guide after a Web edit", async () => {
	const { temp, root, env, run, spawn, command, kiros } = fixture();
	const web = Bun.spawn(command("web", "--port", "0"), {
		env,
		cwd: root,
		stdout: "pipe",
	});
	try {
		const reader = web.stdout.getReader();
		const address = new TextDecoder()
			.decode((await reader.read()).value)
			.trim()
			.replace("kiros.localhost", "127.0.0.1");
		reader.releaseLock();
		const api = async (method: string, params = {}) => {
			const response = await fetch(new URL("api", address), {
				method: "POST",
				headers: {
					Origin: new URL(address).origin,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ method, params }),
			});
			const data = await response.json();
			if (!response.ok) throw Error(data.error);
			return data;
		};
		const file = join(root, relativeGuide);
		const bundled = kiros("playbook", "bug-fix");
		expect(bundled).not.toBe(file);
		expect(existsSync(file)).toBe(false);

		kiros("setup", "--versioned");
		expect(existsSync(file)).toBe(false);
		expect(kiros("setup", "--share-bug-fix")).toContain(relativeGuide);
		expect(kiros("playbook", "bug-fix")).toBe(file);
		expect((await api("web.projectRules")).guides).toContain(guide);
		const before = await api("web.readProjectGuide", { path: guide });
		expect(before.body).toBe(readFileSync(bundled, "utf8"));

		const body = `${before.body}\nFor the greeting regression, run \`sh check.sh\` from the project root.\n`;
		await api("web.saveProjectGuide", {
			path: guide,
			body,
			revision: before.revision,
		});
		const repeat = spawn(command("setup", "--share-bug-fix"));
		expect(repeat.exitCode).toBe(1);
		expect(readFileSync(kiros("playbook", "bug-fix"), "utf8")).toBe(body);

		writeFileSync(join(root, "greeting.txt"), "Helo\n");
		writeFileSync(
			join(root, "check.sh"),
			'test "$(cat greeting.txt)" = Hello\n',
		);
		run(["git", "add", "."]);
		run([
			"git",
			"-c",
			"user.name=Test",
			"-c",
			"user.email=test@localhost",
			"commit",
			"-qm",
			"Fixture",
		]);
		const clone = join(temp, "plain-clone");
		run(["git", "clone", "-q", root, clone]);
		expect(run(["cat", relativeGuide], clone)).toBe(body.trim());
		expect(spawn(["sh", "check.sh"], clone).exitCode).toBe(1);
		writeFileSync(join(clone, "greeting.txt"), "Hello\n");
		expect(spawn(["sh", "check.sh"], clone).exitCode).toBe(0);
	} finally {
		web.kill();
		await web.exited;
		rmSync(temp, { recursive: true, force: true });
	}
});

test("bug-fix lookup stays in the current Git project and ignores private or linked paths", () => {
	const { temp, root, run, spawn, command, kiros } = fixture();
	try {
		const bundled = kiros("playbook", "bug-fix");
		const catalog = kiros("playbook");
		const role = kiros("playbook", "kiros-triage");
		const other = kiros("playbook", "feature");
		const folder = join(root, ".kiros/playbooks");
		mkdirSync(folder, { recursive: true });
		for (const name of ["bug-fix", "feature", "kiros-triage", "unknown"])
			writeFileSync(join(folder, `${name}.md`), "Project guide");
		expect(kiros("-C", folder, "playbook", "bug-fix")).toBe(
			join(root, relativeGuide),
		);
		expect(kiros("playbook", "feature")).toBe(other);
		expect(kiros("playbook", "kiros-triage")).toBe(role);
		expect(kiros("playbook")).toBe(catalog);
		expect(spawn(command("playbook", "unknown")).exitCode).toBe(1);
		expect(run(command("playbook", "bug-fix"), temp)).toBe(bundled);

		rmSync(join(root, relativeGuide));
		symlinkSync(join(folder, "feature.md"), join(root, relativeGuide));
		expect(kiros("playbook", "bug-fix")).toBe(bundled);
		expect(spawn(command("setup", "--share-bug-fix")).exitCode).toBe(1);
		expect(readFileSync(join(root, relativeGuide), "utf8")).toBe(
			"Project guide",
		);

		rmSync(join(root, relativeGuide));
		kiros("setup", "--local");
		expect(spawn(command("setup", "--share-bug-fix")).exitCode).toBe(1);
		expect(existsSync(join(root, relativeGuide))).toBe(false);
		writeFileSync(join(root, relativeGuide), "Private guide");
		expect(kiros("playbook", "bug-fix")).toBe(bundled);
		expect(readFileSync(join(root, relativeGuide), "utf8")).toBe(
			"Private guide",
		);
	} finally {
		rmSync(temp, { recursive: true, force: true });
	}
});
