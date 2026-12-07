import type { Database } from "bun:sqlite";
import { randomUUID } from "node:crypto";
import { readPlan } from "./plan";

type Owner = {
	token: string;
	runtime: "claude" | "codex";
	address: string | null;
	checkpoint: string;
	previous: string | null;
	attempted: number;
};

export function owner(db: Database, id: string) {
	return db
		.query<Owner, [string]>(
			"SELECT * FROM owners WHERE objective=? ORDER BY rowid DESC LIMIT 1",
		)
		.get(id);
}

type Terminal = {
	address: string;
	state: string;
	labels: Record<string, string>;
};
function hc(argv: string[], allowMissing = false): Terminal | null {
	const p = Bun.spawnSync(["hc", ...argv], { timeout: 10000 });
	if (p.exitCode !== 0) {
		const message = p.stderr.toString().trim() || p.stdout.toString().trim();
		if (allowMissing && !p.signalCode) {
			try {
				if (JSON.parse(message).error.kind === "not_found") return null;
			} catch {}
		}
		throw Error(
			message ||
				"Herdr did not confirm the operation. Inspect the terminal before retrying.",
		);
	}
	return JSON.parse(p.stdout.toString()) as Terminal;
}
const terminalName = (token: string) =>
	`ki-${token.replaceAll("-", "").slice(0, 28)}`;
function lookup(row: Owner) {
	const term = hc(
		["get", "--json", row.address ?? terminalName(row.token)],
		true,
	);
	if (term && term.labels?.["kiros-owner"] !== row.token)
		throw Error("Terminal ownership changed. Inspect Herdr before continuing.");
	return term;
}

export function launch(
	db: Database,
	id: string,
	workspace: string,
	runtime: unknown,
	transfer?: { from: string; checkpoint: string },
) {
	if (!Bun.which("hc"))
		throw Error(
			"Install Herdr Core (hc) to launch a session, or use objective.start with an existing agent.",
		);
	const reserved = db
		.transaction(() => {
			const current = owner(db, id);
			const selected =
				runtime ??
				current?.runtime ??
				(Bun.which("codex") ? "codex" : "claude");
			if (selected !== "codex" && selected !== "claude")
				throw Error("Choose codex or claude.");
			if (!Bun.which(selected))
				throw Error(`Install ${selected} or choose another runtime.`);
			if (current && !transfer) {
				if (selected !== current.runtime)
					throw Error("Use handoff to change the owner.");
				return current;
			}
			if (
				transfer &&
				current?.previous === transfer.from &&
				current.runtime === selected &&
				current.checkpoint === transfer.checkpoint
			)
				return current;
			if (transfer && current?.token !== transfer.from)
				throw Error("Owner changed. Read the current owner before handoff.");
			if (
				transfer &&
				current?.address &&
				process.env.HC_TERMINAL_ID === current.address
			)
				throw Error("Run handoff from a separate terminal.");
			const token = randomUUID();
			db.query(
				"INSERT INTO owners(objective,token,runtime,previous,checkpoint) VALUES(?,?,?,?,?)",
			).run(
				id,
				token,
				selected,
				current?.token ?? null,
				transfer?.checkpoint ?? "",
			);
			return owner(db, id) as Owner;
		})
		.immediate();

	// Commit the dispatch claim before touching the terminal. An ambiguous launch can never spawn twice.
	const claimed = db
		.query("UPDATE owners SET attempted=1 WHERE token=? AND attempted=0")
		.run(reserved.token).changes;
	return db
		.transaction(() => {
			if (owner(db, id)?.token !== reserved.token)
				throw Error("Owner changed before launch.");
			const existing = lookup(reserved);
			if (existing) {
				if (existing.state !== "live")
					throw Error("Owner session ended. Use handoff to resume.");
				db.query("UPDATE owners SET address=? WHERE token=?").run(
					existing.address,
					reserved.token,
				);
				return owner(db, id);
			}
			if (reserved.address || !claimed)
				throw Error(
					"Session not confirmed. Inspect Herdr, then use handoff to start a new session.",
				);
			if (reserved.previous) {
				const priorOwners = db
					.query<Owner, [string, string]>(
						"SELECT * FROM owners WHERE objective=? AND token<>? AND retired=0 ORDER BY rowid",
					)
					.all(id, reserved.token);
				for (const prior of priorOwners) {
					const terminal = lookup(prior);
					if (terminal?.state === "live") {
						if (process.env.HC_TERMINAL_ID === terminal.address)
							throw Error("Run handoff from a separate terminal.");
						hc(["kill", "--json", terminal.address]);
						if (lookup(prior)?.state === "live")
							throw Error("Previous session is still running.");
					}
					db.query("UPDATE owners SET retired=1 WHERE token=?").run(
						prior.token,
					);
				}
			}
			const framing = readPlan(db, id)
				? "Resume the recorded playbook and plan from objective.get."
				: `To select the playbook, use ${reserved.runtime === "codex" ? "$poteto-mode" : "/poteto-mode"} unless the operator prescribed another workflow. Open its SKILL.md, runtime adapter and the selected playbook before recording its name with objective.plan. If the skill is missing from the catalog, check the installed skill paths in the Kiros skill.`;
			const prompt = `You own Kiros objective ${id}. Run kiros show ${id} now in this checkout. Read the objective, context, current handoff checkpoint, practices and inbox. Read the project memory index when listed and follow the links needed for this objective. Pass relevant guides to delegated workers. Follow the Kiros skill. ${framing} Publish the first task-specific steps together with a short objective title naming the outcome in the user's language. Omit title on later plan revisions unless asked to rename the objective. Report step.start and step.done with evidence, scope decisions to affected steps, and continue independent work. Delegate as appropriate and deliver the review artifact. Record routine objective progress directly. Investigate before asking. Before crossing an authorization boundary or taking a destructive or security-sensitive action, submit decision.ask and wait for a valid human answer on the affected work. Use decision.ask for human decisions with a stable key, owner, options and investigation. For avoidable setup or workflow blockers include the stable cause and proposed practice. Only proceed on a valid answer. Inspect git status before editing.`;
			const term = hc([
				"run",
				"--json",
				"--bg",
				"--no-parent",
				"--outlive-parent",
				"--no-notify",
				"--name",
				terminalName(reserved.token),
				"--label",
				`kiros-owner=${reserved.token}`,
				"--cwd",
				workspace,
				"--",
				Bun.which(reserved.runtime) ?? reserved.runtime,
				...(reserved.runtime === "codex"
					? ["--no-daemon", "--yolo"]
					: ["--dangerously-skip-permissions"]),
				prompt,
			]);
			if (term?.state !== "live" || !/^t[a-z0-9]+$/i.test(term.address))
				throw Error(
					"Herdr did not confirm a live owner. Inspect Herdr before retrying.",
				);
			db.query("UPDATE owners SET address=? WHERE token=?").run(
				term.address,
				reserved.token,
			);
			return owner(db, id);
		})
		.immediate();
}
