import type { Database } from "bun:sqlite";
import { randomUUID } from "node:crypto";
import { basename } from "node:path";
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
	argv: string[];
	status?: { state: string } | null;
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

// Commit the answer before notifying: the owner's next read must already see the decision.
export function notifyDecision(
	db: Database,
	item: { objective: string; ref: string; revision: number; status: string },
) {
	const session = owner(db, item.objective);
	if (!session?.address) return { state: "no_owner" };
	const key = [item.ref, item.revision, item.status] as const;
	const claimed = db
		.query("INSERT OR IGNORE INTO decision_wakes VALUES(?,?,?,'unconfirmed')")
		.run(...key);
	if (!claimed.changes) {
		const previous = db
			.query<{ state: string }, [string, number, string]>(
				"SELECT state FROM decision_wakes WHERE ref=? AND revision=? AND outcome=?",
			)
			.get(...key);
		return previous ?? { state: "unavailable" };
	}
	let sending = false;
	try {
		const term = lookup(session);
		if (
			term?.state !== "live" ||
			basename(term.argv[0] ?? "") !== session.runtime
		)
			throw Error("The owner terminal is unavailable.");
		if (term.status?.state === "blocked")
			throw Error("The owner terminal requires input.");
		if (owner(db, item.objective)?.token !== session.token)
			throw Error("The owner changed during notification.");
		const message = `Kiros decision ${item.ref} changed. Read kiros show ${item.objective}, apply the recorded outcome and continue available work. Respect remaining blockers.`;
		sending = true;
		const sent = Bun.spawnSync(
			["hc", "send", "--json", term.address, message],
			{ timeout: 90000 },
		);
		if (sent.exitCode !== 0 && !sent.signalCode) {
			let error: { kind?: string; message?: string } | undefined;
			try {
				error = JSON.parse(
					sent.stderr.toString() || sent.stdout.toString(),
				).error;
			} catch {
				/* An empty or malformed reply cannot confirm delivery. */
			}
			if (["blocked", "not_found", "finished"].includes(error?.kind ?? "")) {
				sending = false;
				throw Error(error?.message ?? "Herdr could not deliver to the owner.");
			}
		}
		if (
			sent.exitCode !== 0 ||
			!Number.isInteger(JSON.parse(sent.stdout.toString()).turn)
		)
			throw Error(
				"Herdr did not confirm delivery. Inspect the owner terminal.",
			);
		db.query(
			"UPDATE decision_wakes SET state='sent' WHERE ref=? AND revision=? AND outcome=?",
		).run(...key);
		return { state: "sent" };
	} catch (error) {
		// After an ambiguous send, replaying the answer must not submit another turn.
		if (!sending)
			db.query(
				"DELETE FROM decision_wakes WHERE ref=? AND revision=? AND outcome=?",
			).run(...key);
		return {
			state: sending ? "unconfirmed" : "unavailable",
			reason: error instanceof Error ? error.message : String(error),
		};
	}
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
			const prompt = `You own Kiros objective ${id}. Run kiros show ${id} now in this checkout. Read the objective, context, current handoff checkpoint, practices and inbox. Read the project memory index when listed and follow the links needed for this objective. Pass relevant guides to delegated workers. Follow the Kiros skill. ${framing} Publish the first task-specific steps together with a short objective title naming the outcome in the user's language. Record the kinds explicitly requested in the objective text as requestedDeliverables, and all planned kinds as deliverables in objective.plan. Call result.publish only when PR publication is authorized. Omit title on later plan revisions unless asked to rename the objective. Report step.start and step.done with evidence, scope decisions to affected steps, and continue independent work. Delegate as appropriate. For a feature, use the kiros-feature-review skill before delivery. Record routine objective progress directly. Investigate before asking. Before crossing an authorization boundary or taking a destructive or security-sensitive action, submit decision.ask and wait for a valid human answer on the affected work. Use decision.ask for human decisions with a stable key, owner, options and investigation. For avoidable setup or workflow blockers include the stable cause and proposed practice. If all work is blocked, run kiros wait for the objective and read kiros show when it returns. On a Kiros decision notification, read the current outcome and resume only eligible work. Inspect git status before editing.`;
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
