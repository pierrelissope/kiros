import { isUtf8 } from "node:buffer";
import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copyConfig, localConfig } from "./local-config";
import { git } from "./project";

export function checkout(
	root: string,
	state: string,
	id: string,
	base: string,
) {
	const dir = join(state, "work", Buffer.from(id).toString("hex"));
	mkdirSync(join(state, "work"), { recursive: true });
	if (existsSync(dir)) {
		const top = git(dir, "rev-parse", "--show-toplevel").trim();
		if (
			realpathSync(top) !== realpathSync(dir) ||
			git(dir, "rev-parse", "HEAD").trim() !== base ||
			realpathSync(
				git(
					dir,
					"rev-parse",
					"--path-format=absolute",
					"--git-common-dir",
				).trim(),
			) !==
				realpathSync(
					git(
						root,
						"rev-parse",
						"--path-format=absolute",
						"--git-common-dir",
					).trim(),
				)
		)
			throw Error(
				"Existing objective checkout differs from the reserved baseline.",
			);
	} else git(root, "worktree", "add", "--detach", dir, base);
	const config = localConfig(state, id);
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
	const results = verifyCommit(dir, head, checks, local ? config : undefined);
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
	config?: string,
) {
	const temp = mkdtempSync(join(tmpdir(), "kiros-check-"));
	const path = join(temp, "checkout");
	try {
		git(dir, "worktree", "add", "--detach", path, head);
		if (config) copyConfig(config, join(path, ".kiros"));
		const home = join(temp, "home");
		mkdirSync(home);
		const env = { PATH: process.env.PATH, LANG: "C", HOME: home, TMPDIR: temp };
		return checks.map((command) => {
			const proc = Bun.spawnSync(["sh", "-c", command], {
				cwd: path,
				env,
				stdout: "pipe",
				stderr: "pipe",
				timeout: 300000,
			});
			return {
				command,
				passed: proc.exitCode === 0 && !proc.signalCode,
				output: (proc.stdout.toString() + proc.stderr.toString()).slice(-16000),
			};
		});
	} finally {
		try {
			if (
				Bun.spawnSync(["git", "-C", path, "rev-parse", "--git-dir"])
					.exitCode === 0
			)
				git(dir, "worktree", "remove", "--force", path);
		} finally {
			rmSync(temp, { recursive: true, force: true });
		}
	}
}
