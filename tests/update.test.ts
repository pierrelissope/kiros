import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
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
		for (const f of ["install.sh", "src", "skills", "web", "vendor"])
			cpSync(join(source, f), join(upstream, f), { recursive: true });
		git("init", "-q", "-b", "main");
		git(
			"config",
			"--global",
			`url.file://${upstream}.insteadOf`,
			"https://github.com/pierrelissope/kiros.git",
		);
		const initial = commit("Initial CLI");
		run(upstream, "sh", "./install.sh");
		expect(readFileSync(marker, "utf8").trim()).toBe(initial);
		for (const runtime of [".agents", ".claude"]) {
			const review = "skills/kiros-feature-review/SKILL.md";
			expect(readFileSync(join(temp, runtime, review), "utf8")).toBe(
				readFileSync(join(upstream, review), "utf8"),
			);
		}
		run(temp, exe, "--version");
		expect(existsSync(state)).toBe(false);

		const listener = Bun.spawn([exe, "web"], {
			cwd: upstream,
			env,
			stdout: "pipe",
			stderr: "inherit",
		});
		web = listener;
		const reader = listener.stdout.getReader();
		const address = new TextDecoder()
			.decode((await reader.read()).value)
			.trim();
		reader.releaseLock();
		const index = join(upstream, "web/index.html");
		const initialPage = readFileSync(index, "utf8");
		expect(await (await fetch(address)).text()).toContain(
			"<title>Factory · Kiros</title>",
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
			const deadline = Date.now() + 10000;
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
		const next = commit("Update skill");
		run(temp, exe, "update", "--auto");
		expect(run(temp, exe, "--version")).toMatch(/^\d/);
		for (
			let i = 0;
			i < 200 && readFileSync(marker, "utf8").trim() !== next;
			i++
		)
			await Bun.sleep(50);
		expect(readFileSync(marker, "utf8").trim()).toBe(next);
		expect(readFileSync(installedGuide, "utf8")).toBe(nextSkill);
		await waitForTitle("Factory v2");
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
	} finally {
		if (web) {
			web.kill();
			await web.exited;
		}
		rmSync(temp, { recursive: true, force: true });
	}
}, 30_000);
