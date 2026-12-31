import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
	cpSync,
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

test("manual and automatic Kiros updates refresh the running web client and respect opt-out and failed installs", async () => {
	const temp = mkdtempSync(join(tmpdir(), "kiros-upgrade-test-"));
	const upstream = join(temp, "source");
	const bin = join(temp, "bin");
	const exe = join(bin, "kiros");
	const marker = join(bin, ".kiros-installed");
	const state = join(temp, "state");
	const config = join(temp, "gitconfig");
	const env = {
		...process.env,
		KIROS_BIN_DIR: bin,
		KIROS_HOME: join(temp, "catalog"),
		KIROS_SKILL_HOME: temp,
		XDG_STATE_HOME: state,
		GIT_CONFIG_GLOBAL: config,
		GIT_CONFIG_NOSYSTEM: "1",
	};
	const run = (cwd: string, cmd: string, ...args: string[]) =>
		execFileSync(cmd, args, {
			cwd,
			env,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "pipe"],
		}).trim();
	const git = (...args: string[]) => run(upstream, "git", ...args);
	const commit = (text: string) => {
		git("add", ".");
		git(
			"-c",
			"user.name=Test",
			"-c",
			"user.email=test@localhost",
			"commit",
			"-qm",
			text,
		);
		return git("rev-parse", "HEAD");
	};
	let web: ReturnType<typeof Bun.spawn> | undefined;
	try {
		mkdirSync(upstream);
		const source = resolve(import.meta.dir, "..");
		for (const f of [
			"install.sh",
			"package.json",
			"bun.lock",
			"tsconfig.json",
			"src",
			"skills",
			"web",
			"vendor",
		])
			cpSync(join(source, f), join(upstream, f), { recursive: true });
		const external = join(temp, "local-only");
		mkdirSync(external);
		writeFileSync(join(external, "SKILL.md"), "Local to the build machine");
		symlinkSync(external, join(upstream, "skills/local-only"), "dir");
		git("init", "-q", "-b", "main");
		git(
			"config",
			"--global",
			`url.file://${upstream}.insteadOf`,
			"https://github.com/pierrelissope/kiros.git",
		);
		const consumer = join(temp, "consumer/node_modules/kiros");
		for (const f of ["src", "skills", "web", "vendor"])
			cpSync(join(upstream, f), join(consumer, f), { recursive: true });
		const packagedCli = join(consumer, "src/cli.ts");
		expect(
			run(temp, process.execPath, packagedCli, "playbook", "feature"),
		).toBe(
			realpathSync(
				join(consumer, "skills/pstack/skills/poteto-mode/playbooks/feature.md"),
			),
		);
		run(temp, process.execPath, packagedCli, "install-skills");
		const separate = join(temp, "custom-profile");
		const custom = join(separate, ".claude/skills/poteto-mode");
		mkdirSync(custom, { recursive: true });
		writeFileSync(join(custom, "SKILL.md"), "My own router");
		expect(() =>
			execFileSync(process.execPath, [packagedCli, "install-skills"], {
				env: { ...env, KIROS_SKILL_HOME: separate },
				stdio: "pipe",
			}),
		).toThrow();
		expect(readFileSync(join(custom, "SKILL.md"), "utf8")).toBe(
			"My own router",
		);
		const initial = commit("Initial CLI");
		run(upstream, "sh", "./install.sh");
		expect(existsSync(join(upstream, "node_modules"))).toBe(false);
		expect(readFileSync(marker, "utf8").trim()).toBe(initial);
		for (const runtime of [".agents", ".claude"]) {
			const review = "skills/kiros-feature-review/SKILL.md";
			expect(readFileSync(join(temp, runtime, review), "utf8")).toBe(
				readFileSync(join(upstream, review), "utf8"),
			);
		}
		run(temp, exe, "--version");
		expect(existsSync(state)).toBe(false);

		writeFileSync(
			join(bin, "hc"),
			`#!/bin/sh
case "$1" in
ls) echo '{"terminals":[{"address":"t1","state":"live"}]}' ;;
attach) exec cat ;;
esac`,
			{ mode: 0o755 },
		);
		run(upstream, exe, "add", "Terminal", "--id", "live");
		run(upstream, exe, "attach", "live", "demo", "herdr", "t1");
		const listener = Bun.spawn([exe, "web", "--port", "0"], {
			cwd: upstream,
			env: { ...env, PATH: `${bin}:${process.env.PATH}` },
			stdout: "pipe",
			stderr: "inherit",
		});
		web = listener;
		const reader = listener.stdout.getReader();
		const address = new TextDecoder()
			.decode((await reader.read()).value)
			.trim()
			.replace("kiros.localhost", "127.0.0.1");
		reader.releaseLock();
		const index = join(upstream, "web/index.html");
		const initialPage = readFileSync(index, "utf8");
		expect(await (await fetch(address)).text()).toContain(
			"<title>Factory · Kiros</title>",
		);
		expect(await (await fetch(new URL("react", address))).text()).toContain(
			"/react.js",
		);
		const pageTitle = async () => {
			try {
				return (await (await fetch(address)).text()).match(
					/<title>(.*?)<\/title>/,
				)?.[1];
			} catch {
				return undefined;
			} // The same port is briefly rebound during an update.
		};
		async function waitForTitle(expected: string) {
			const deadline = Date.now() + 20000;
			while (Date.now() < deadline) {
				if ((await pageTitle()) === expected) return;
				await Bun.sleep(100);
			}
			expect(await pageTitle()).toBe(expected);
		}
		writeFileSync(index, initialPage.replace("Factory · Kiros", "Factory v2"));
		const guide = join(upstream, "skills", "kiros", "SKILL.md");
		const installedGuide = join(temp, ".claude", "skills", "kiros", "SKILL.md");
		const nextSkill = `${readFileSync(guide, "utf8")}\nSecond revision\n`;
		writeFileSync(guide, nextSkill);
		const feature = "skills/pstack/skills/poteto-mode/playbooks/feature.md";
		const originalPath = run(temp, exe, "playbook", "feature");
		const original = readFileSync(originalPath, "utf8");
		expect(original).toBe(readFileSync(join(upstream, feature), "utf8"));
		const router = run(temp, exe, "skill", "poteto-mode");
		for (const role of ["kiros-triage", "kiros-coordinator", "kiros-review"]) {
			const bundled = run(temp, exe, "playbook", role);
			expect(readFileSync(router, "utf8")).toContain(`kiros playbook ${role}`);
			expect(readFileSync(bundled, "utf8")).toBe(
				readFileSync(resolve(router, "../playbooks", `${role}.md`), "utf8"),
			);
		}
		for (const guide of ["codex", "claude-code", "portable"])
			expect(
				existsSync(resolve(router, "../../../docs/harness", `${guide}.md`)),
			).toBe(true);
		expect(run(temp, exe, "skill").split("\n")).toContain(
			"kiros-feature-review",
		);
		expect(run(temp, exe, "skill").split("\n")).not.toContain("local-only");
		expect(run(temp, exe, "playbook").split("\n")).toContain("investigation");
		expect(() => run(temp, exe, "playbook", "../feature")).toThrow();
		for (const dir of [".agents", ".claude"])
			expect(realpathSync(join(temp, dir, "skills/poteto-mode/SKILL.md"))).toBe(
				realpathSync(router),
			);
		writeFileSync(
			join(upstream, feature),
			`${original}\nUpdated feature playbook.\n`,
		);
		const socketUrl = new URL(
			"terminal?id=live&session=worker%3Ademo&address=t1",
			address,
		);
		socketUrl.protocol = "ws:";
		const BunSocket = WebSocket as unknown as new (
			url: string,
			options: Bun.WebSocketOptions,
		) => WebSocket;
		const terminal = new BunSocket(socketUrl.href, {
			headers: { Origin: new URL(address).origin },
		});
		await new Promise<void>((resolve, reject) => {
			terminal.onopen = () => resolve();
			terminal.onerror = () => reject(Error("Terminal failed to connect"));
		});
		const next = commit("Update skill and playbook");
		run(temp, exe, "update", "--auto");
		// The idle web server must detect this update without another CLI call.
		for (
			let i = 0;
			i < 400 && readFileSync(marker, "utf8").trim() !== next;
			i++
		)
			await Bun.sleep(50);
		expect(readFileSync(marker, "utf8").trim()).toBe(next);
		expect(readFileSync(installedGuide, "utf8")).toBe(nextSkill);
		// An active terminal must keep the original web server reachable.
		await Bun.sleep(2000);
		expect(terminal.readyState).toBe(WebSocket.OPEN);
		expect(await pageTitle()).toBe("Factory · Kiros");
		terminal.close();
		await waitForTitle("Factory v2");
		expect(
			readFileSync(run(temp, exe, "playbook", "feature"), "utf8"),
		).toContain("Updated feature playbook.");
		expect(readFileSync(originalPath, "utf8")).toBe(original);
		for (const dir of [".agents", ".claude"])
			expect(realpathSync(join(temp, dir, "skills/poteto-mode/SKILL.md"))).toBe(
				realpathSync(run(temp, exe, "skill", "poteto-mode")),
			);
		expect(run(temp, exe, "upgrade")).toContain("up to date");

		run(temp, exe, "update", "--no-auto");
		writeFileSync(guide, `${nextSkill}\nThird revision\n`);
		writeFileSync(index, initialPage.replace("Factory · Kiros", "Factory v3"));
		const third = commit("Update web client and skill");
		run(temp, exe, "update", "--scheduled");
		expect(readFileSync(marker, "utf8").trim()).toBe(next);
		writeFileSync(installedGuide, "Local customization");
		expect(() => run(temp, exe, "upgrade")).toThrow();
		expect(readFileSync(marker, "utf8").trim()).toBe(next);
		expect(readFileSync(installedGuide, "utf8")).toBe("Local customization");
		expect(await pageTitle()).toBe("Factory v2");
		writeFileSync(installedGuide, nextSkill);
		expect(run(temp, exe, "upgrade")).toContain(third.slice(0, 7));
		expect(readFileSync(marker, "utf8").trim()).toBe(third);
		await waitForTitle("Factory v3");

		writeFileSync(index, initialPage.replace("Factory · Kiros", "Factory v4"));
		git("add", "web/index.html");
		git(
			"-c",
			"user.name=Test",
			"-c",
			"user.email=test@localhost",
			"commit",
			"--amend",
			"-qm",
			"fix(web): update factory title",
		);
		const rewritten = git("rev-parse", "HEAD");
		expect(rewritten).not.toBe(third);
		run(temp, exe, "update", "--auto");
		expect(run(temp, exe, "update", "--scheduled")).toContain(
			"Keeping local build",
		);
		expect(readFileSync(marker, "utf8").trim()).toBe(third);
		expect(run(temp, exe, "upgrade")).toContain(
			`Updated Kiros, its web client and its skills to ${rewritten.slice(0, 7)}.`,
		);
		expect(readFileSync(marker, "utf8").trim()).toBe(rewritten);
		await waitForTitle("Factory v4");
	} finally {
		if (web) {
			web.kill();
			await web.exited;
		}
		rmSync(temp, { recursive: true, force: true });
	}
}, 60_000);
