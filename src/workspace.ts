import { isUtf8 } from "node:buffer";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { isAbsolute, join, relative, sep } from "node:path";
import { copyConfig, localConfig } from "./local-config";
import { git } from "./project";

function commonDirectory(root: string) {
	return realpathSync(
		git(root, "rev-parse", "--path-format=absolute", "--git-common-dir").trim(),
	);
}

function checkoutParent(path: string, common: string) {
	const directory = realpathSync(path);
	const offset = relative(common, directory);
	if (
		(!isAbsolute(offset) && offset.split(sep)[0] !== "..") ||
		directory.split(sep).some((part) => part.toLowerCase() === ".git")
	)
		throw Error("New worktrees require a directory outside .git.");
	return directory;
}

function digest(value: string) {
	return createHash("sha256").update(value).digest("hex");
}

export function checkout(
	root: string,
	state: string,
	id: string,
	base: string,
	kind: "objectives" | "reviewers" = "objectives",
) {
	const common = commonDirectory(root);
	const metadata = kind === "reviewers" ? join(state, kind) : state;
	const legacy = join(metadata, "work", Buffer.from(id).toString("hex"));
	let dir = legacy;
	if (!existsSync(legacy)) {
		const location = join(
			process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"),
			"kiros",
			"worktrees",
			digest(common),
			kind,
		);
		mkdirSync(location, { recursive: true, mode: 0o700 });
		dir = join(checkoutParent(location, common), digest(id));
	}
	if (existsSync(dir)) {
		const top = git(dir, "rev-parse", "--show-toplevel").trim();
		if (
			realpathSync(top) !== realpathSync(dir) ||
			git(dir, "rev-parse", "HEAD").trim() !== base ||
			commonDirectory(dir) !== common
		)
			throw Error(
				"Existing objective checkout differs from the reserved baseline.",
			);
	} else git(root, "worktree", "add", "--detach", dir, base);
	const config = localConfig(metadata, id);
	if (existsSync(config) && !existsSync(join(dir, ".kiros")))
		copyConfig(config, join(dir, ".kiros"));
	return dir;
}

export function snapshot(
	dir: string,
	base: string,
	checks: string[],
	config: string,
) {
	if (git(dir, "status", "--porcelain").trim())
		throw Error(
			"Commit the intended changes in the objective checkout before finishing.",
		);
	const head = git(dir, "rev-parse", "HEAD").trim();
	git(dir, "merge-base", "--is-ancestor", base, head);
	const local = existsSync(config);
	if (
		local &&
		git(
			dir,
			"rev-list",
			"--full-history",
			"-1",
			`${base}..${head}`,
			"--",
			".kiros",
		)
	)
		throw Error(
			"The objective history contains a commit with local .kiros files.",
		);
	const results = verifyCommit(dir, head, checks, local ? { config } : {});
	const bytes = execFileSync(
		"git",
		["diff", "--binary", "--full-index", base, head],
		{ cwd: dir, maxBuffer: 64 * 1024 * 1024 },
	);
	const patchEncoding = isUtf8(bytes) ? ("utf8" as const) : ("base64" as const);
	return {
		base,
		head,
		checks: results,
		patch: bytes.toString(patchEncoding),
		patchEncoding,
	};
}

export function verifyCommit(
	dir: string,
	head: string,
	checks: string[],
	{
		config,
		prerequisites,
	}: { config?: string; prerequisites?: ReadonlySet<string> } = {},
) {
	let temp: string;
	try {
		temp = mkdtempSync(
			join(checkoutParent(tmpdir(), commonDirectory(dir)), "kiros-check-"),
		);
	} catch (error) {
		throw Error(
			`Could not allocate a temporary verification checkout: ${error instanceof Error ? error.message : String(error)}`,
		);
	}
	const path = join(temp, "checkout");
	let added = false;
	try {
		const home = join(temp, "home");
		try {
			git(dir, "worktree", "add", "--detach", path, head);
			added = true;
			if (config) copyConfig(config, join(path, ".kiros"));
			mkdirSync(home);
		} catch (error) {
			throw Error(
				`Verification checkout setup failed: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
		const env = { PATH: process.env.PATH, LANG: "C", HOME: home, TMPDIR: temp };
		let blockedBy: string | undefined;
		return checks.map((command) => {
			if (blockedBy)
				return {
					command,
					passed: false,
					blockedBy,
					output: `Skipped because configured project check failed: ${blockedBy}`,
				};
			const proc = Bun.spawnSync(["sh", "-c", command], {
				cwd: path,
				env,
				stdout: "pipe",
				stderr: "pipe",
				timeout: 300000,
			});
			const passed = proc.exitCode === 0 && !proc.signalCode;
			const output = (proc.stdout.toString() + proc.stderr.toString()).slice(
				-16000,
			);
			if (!passed && prerequisites?.has(command)) {
				blockedBy = command;
				const cause = proc.signalCode ?? `exit ${proc.exitCode}`;
				return {
					command,
					passed,
					prerequisiteFailed: true as const,
					output: `Configured project check failed (${cause}).\n${output}`,
				};
			}
			return { command, passed, output };
		});
	} finally {
		try {
			if (added || existsSync(join(path, ".git")))
				git(dir, "worktree", "remove", "--force", path);
		} finally {
			rmSync(temp, { recursive: true, force: true });
		}
	}
}
