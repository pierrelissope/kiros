import { Database } from "bun:sqlite";
import { execFileSync, spawn } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";

const repository = "https://github.com/pierrelissope/kiros.git";
const compiled = Bun.main.startsWith("/$bunfs/");
const cli = compiled ? process.execPath : Bun.main;
const stateDir = join(
	process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"),
	"kiros",
);
const stateFile = join(stateDir, "updates.sqlite3");
const day = 86_400_000;
const webCheckInterval = 5 * 60_000;

function run(command: string, args: string[], cwd: string, env = process.env) {
	return execFileSync(command, args, {
		cwd,
		env: { ...env, GIT_TERMINAL_PROMPT: "0" },
		encoding: "utf8",
		timeout: 120_000,
		stdio: ["ignore", "pipe", "pipe"],
	}).trim();
}

function installation(cwd: string) {
	const binDir = dirname(cli);
	const marker = join(binDir, ".kiros-installed");
	let revision: string;
	let globalCli: string | undefined;
	if (compiled && existsSync(marker)) {
		revision = readFileSync(marker, "utf8").trim();
	} else if (!compiled) {
		globalCli = join(run(process.execPath, ["pm", "bin", "-g"], cwd), "kiros");
		if (!existsSync(globalCli) || realpathSync(globalCli) !== realpathSync(cli))
			throw Error(
				"Run the installed kiros command to update. Update a source checkout with Git.",
			);
		const tag = join(dirname(binDir), ".bun-tag");
		revision = existsSync(tag)
			? readFileSync(tag, "utf8")
					.trim()
					.replace(/^pierrelissope-kiros-/, "")
			: "";
	} else {
		throw Error(
			"Use ./install.sh to register this standalone installation first.",
		);
	}

	return { revision, binDir, globalCli };
}

// Key the update signal by the installed command so independent installations stay isolated.
function webUpdateFile(command: string) {
	return join(stateDir, `web-${Bun.hash(command).toString(16)}.revision`);
}

export function followWebUpdates(
	server: Pick<
		Bun.Server<unknown>,
		"port" | "pendingWebSockets" | "pendingRequests" | "stop"
	>,
) {
	const execve = process.execve;
	const port = server.port;
	if (!execve || !port) return;
	let command: string;
	try {
		command = installation(process.cwd()).globalCli ?? cli;
	} catch {
		// Checkouts and unregistered standalone builds are managed by their developer.
		return;
	}
	const file = webUpdateFile(command);
	const modified = () => statSync(file, { throwIfNoEntry: false })?.mtimeMs;
	const initial = modified();
	// Several repositories can share an installation. Only the server that
	// claims the due check in SQLite starts an updater.
	let nextPoll = 0;
	const timer = setInterval(async () => {
		const current = modified();
		if (current === undefined || current === initial) {
			if (Date.now() >= nextPoll) {
				nextPoll = Date.now() + 10_000;
				checkForAutomaticUpdate(webCheckInterval);
			}
			return;
		}
		// stop(false) stops accepting requests while it waits for open sockets.
		// Keep serving all tabs until the last interactive terminal detaches.
		if (server.pendingWebSockets || server.pendingRequests) return;
		clearInterval(timer);
		await server.stop(false);
		const argv = [
			process.execPath,
			...(compiled ? [] : [command]),
			"web",
			"--port",
			String(port),
		];
		execve(process.execPath, argv, process.env);
	}, 1500);
	timer.unref();
}

function installUpdate(cwd: string, scheduled: boolean) {
	const { revision, binDir, globalCli } = installation(cwd);
	const remote = run(
		"git",
		["ls-remote", "--exit-code", repository, "refs/heads/main"],
		cwd,
	).split(/\s/)[0];
	if (!/^[0-9a-f]{40}$/.test(remote))
		throw Error("Could not identify the main commit.");
	if (/^[0-9a-f]{7,40}$/.test(revision) && remote.startsWith(revision)) {
		if (globalCli) run(process.execPath, [globalCli, "install-skills"], cwd);
		return `Kiros is up to date (${remote.slice(0, 7)}).`;
	}
	if (globalCli) {
		run(
			process.execPath,
			["add", "--global", `github:pierrelissope/kiros#${remote}`],
			cwd,
		);
		run(process.execPath, [globalCli, "install-skills"], cwd);
	} else {
		run(
			"git",
			[
				"clone",
				"--quiet",
				"--single-branch",
				"--branch",
				"main",
				repository,
				".",
			],
			cwd,
		);
		run("git", ["checkout", "--quiet", "--detach", remote], cwd);
		if (scheduled && /^[0-9a-f]{40}$/.test(revision)) {
			try {
				run("git", ["merge-base", "--is-ancestor", revision, remote], cwd);
			} catch {
				return `Keeping local build ${revision.slice(0, 7)}. Its commit has not reached upstream main (${remote.slice(0, 7)}).`;
			}
		}
		run("sh", ["./install.sh"], cwd, { ...process.env, KIROS_BIN_DIR: binDir });
	}
	writeFileSync(webUpdateFile(globalCli ?? cli), remote);
	return `Updated Kiros, its web client and its skills to ${remote.slice(0, 7)}.`;
}

export function update(args: string[]) {
	const option = args[0];
	if (
		args.length > 1 ||
		(option && !["--auto", "--no-auto", "--scheduled"].includes(option))
	)
		throw Error("Usage: kiros update [--auto | --no-auto]");
	mkdirSync(stateDir, { recursive: true, mode: 0o700 });
	const db = new Database(stateFile, { create: true });
	try {
		// Let a manual upgrade follow a background installation that still holds the lock.
		db.exec("PRAGMA busy_timeout=10000");
		db.exec(
			"CREATE TABLE IF NOT EXISTS updates(cli TEXT PRIMARY KEY, enabled INTEGER DEFAULT 0, checked INTEGER DEFAULT 0)",
		);
		if (option === "--auto" || option === "--no-auto") {
			if (option === "--auto") installation(tmpdir());
			db.query(
				"INSERT INTO updates(cli,enabled) VALUES(?,?) ON CONFLICT(cli) DO UPDATE SET enabled=excluded.enabled",
			).run(cli, Number(option === "--auto"));
			console.log(
				`Automatic updates ${option === "--auto" ? "enabled" : "disabled"}.`,
			);
			return;
		}
		db.transaction(() => {
			if (
				option === "--scheduled" &&
				!db.query("SELECT 1 FROM updates WHERE cli=? AND enabled=1").get(cli)
			)
				return;
			db.query("UPDATE updates SET checked=? WHERE cli=?").run(Date.now(), cli);
			const temp = mkdtempSync(join(tmpdir(), "kiros-update-"));
			try {
				console.log(installUpdate(temp, option === "--scheduled"));
			} catch (error) {
				// Commit the check time even when offline, so ordinary commands don't retry in a loop.
				console.error(error instanceof Error ? error.message : String(error));
				process.exitCode = 1;
			} finally {
				rmSync(temp, { recursive: true, force: true });
			}
		}).immediate();
	} finally {
		db.close();
	}
}

export function checkForAutomaticUpdate(interval = day) {
	if (!existsSync(stateFile)) return;
	try {
		const db = new Database(stateFile);
		let due: boolean;
		try {
			db.exec("PRAGMA busy_timeout=0");
			const now = Date.now();
			due =
				db
					.query(
						"UPDATE updates SET checked=? WHERE cli=? AND enabled=1 AND checked<=?",
					)
					.run(now, cli, now - interval).changes > 0;
		} finally {
			db.close();
		}
		if (due) {
			const args = [...(compiled ? [] : [cli]), "update", "--scheduled"];
			const child = spawn(process.execPath, args, {
				cwd: tmpdir(),
				detached: true,
				stdio: "ignore",
			});
			child.on("error", () => {});
			child.unref();
		}
	} catch {
		// Installation maintenance must not interrupt an objective or its API output.
	}
}
