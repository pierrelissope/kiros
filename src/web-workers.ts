import { execFile } from "node:child_process";
import { promisify, stripVTControlCharacters } from "node:util";

type Link = { name: string; provider: string; address: string };
export type WorkerObjective = {
	owner: { address: string | null; runtime: string; token: string } | null;
	workers: Link[];
};
type Terminal = {
	address: string;
	parent?: string;
	name?: string;
	agent?: string;
	state: string;
	status?: string;
};
type Session = {
	key: string;
	name: string;
	role: "Owner" | "Worker";
	provider: string;
	address: string | null;
	status: string;
	terminal: boolean;
};

const exec = promisify(execFile);
async function command(app: string, args: string[]) {
	const { stdout } = await exec(app, args, {
		timeout: 4000,
		maxBuffer: 4 * 1024 * 1024,
	});
	return JSON.parse(stdout);
}

export async function workerSessions(objective: WorkerObjective) {
	const sessions: Session[] = [];
	const { owner, workers } = objective;
	if (owner)
		sessions.push({
			key: "owner",
			name: owner.runtime,
			role: "Owner",
			provider: "herdr",
			address: owner.address,
			status: owner.address ? "Linked" : "Starting",
			terminal: false,
		});
	for (const worker of workers)
		sessions.push({
			...worker,
			key: `worker:${worker.name}`,
			role: "Worker",
			status: "Linked",
			terminal: false,
		});
	if (!sessions.some((s) => s.provider === "herdr" && s.address))
		return { sessions, available: true };
	let terminals: Terminal[];
	let ownerMatches: boolean;
	try {
		const args = ["ls", "--all", "--json"];
		const [inventory, owned] = await Promise.all([
			command("hc", args),
			owner?.address
				? command("hc", [...args, "--label", `kiros-owner=${owner.token}`])
				: null,
		]);
		terminals = inventory.terminals;
		ownerMatches =
			owned?.terminals.some((t: Terminal) => t.address === owner?.address) ??
			false;
	} catch {
		return { sessions, available: false };
	}
	const byAddress = new Map(terminals.map((t) => [t.address, t]));
	const roots = new Set<string>();
	for (const session of sessions) {
		if (session.provider !== "herdr" || !session.address) continue;
		const terminal = byAddress.get(session.address);
		if (!terminal || (session.role === "Owner" && !ownerMatches)) {
			session.status = "Unavailable";
			continue;
		}
		session.status =
			terminal.status && terminal.state === "live"
				? terminal.status
				: terminal.state;
		session.terminal = true;
		roots.add(terminal.address);
	}
	for (const t of terminals) {
		if (roots.has(t.address) || t.state !== "live") continue;
		const seen = new Set([t.address]);
		let parent = t.parent;
		while (parent && !roots.has(parent) && !seen.has(parent)) {
			seen.add(parent);
			parent = byAddress.get(parent)?.parent;
		}
		if (parent && roots.has(parent))
			sessions.push({
				key: `terminal:${t.address}`,
				name: t.name || t.agent || t.address,
				role: "Worker",
				provider: "herdr",
				address: t.address,
				status: t.status || t.state,
				terminal: true,
			});
	}
	return { sessions, available: true };
}

export async function checkedTerminal(
	objective: WorkerObjective,
	key: unknown,
) {
	const { sessions } = await workerSessions(objective);
	const session = sessions.find((s) => s.key === key);
	const address = session?.address;
	if (!session?.terminal || !address || !/^t[a-z0-9]+$/i.test(address))
		throw Error("This terminal is unavailable for this objective.");
	return { session, address };
}
export async function workerAction(
	objective: WorkerObjective,
	key: unknown,
	open: boolean,
) {
	const { session, address } = await checkedTerminal(objective, key);
	if (!open) {
		try {
			const screen = await command("hc", [
				"read",
				"--json",
				"--lines",
				"40",
				"--",
				address,
			]);
			return {
				text: stripVTControlCharacters(screen.text).slice(-65536),
				status: session.status,
			};
		} catch {
			throw Error("Could not read the terminal. It may have closed.");
		}
	}
	try {
		const desktop = await command("herdr-app", ["ls"]);
		const visible = desktop.spaces.some(
			(space: { tabs: { terminals: { terminal: string }[] }[] }) =>
				space.tabs.some((tab) =>
					tab.terminals.some((t) => t.terminal === address),
				),
		);
		const result = await command("herdr-app", [
			"do",
			visible ? "pane.focus" : "terminal.keep",
			"--terminal",
			address,
		]);
		if (result.ok === false || result.error) throw Error();
		return { opened: true };
	} catch {
		throw Error(
			`Could not open Herdr. In a terminal, run hc attach ${address}.`,
		);
	}
}
