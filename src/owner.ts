import type { Database } from "bun:sqlite";
import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import { codexModel } from "./codex-model";
import {
	currentFollowUp,
	type FollowUp,
	routerInvocation,
	routingPrompt,
} from "./follow-up";
import { readPlan } from "./plan";
import { descendsFrom, type TerminalNode } from "./terminal-tree";
import { writingInstructions } from "./writing";

const prDeliveryInstructions =
	"Plan a PR by default for repository changes to integrate. Honor explicit alternate delivery instructions, such as import only or no PR. Record a default PR in deliverables only. If there is no patch, remove any default PR from the plan before finishing. Give the PR deliverable a short, descriptive title that follows repository conventions. Call result.publish without asking again only after objective.finish saves a passing review with a PR deliverable and a non-empty patch. Follow the repository's merge policy separately.";

type Owner = {
	session: string | null;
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
			"SELECT owners.*,owner_sessions.session FROM owners LEFT JOIN owner_sessions USING(token) WHERE objective=? AND retired=0 ORDER BY owners.rowid DESC LIMIT 1",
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
function runtimeBinary(name: string) {
	return Bun.which(name, { PATH: process.env.PATH });
}

function hc<T = Terminal>(argv: string[], allowMissing = false): T | null {
	const binary = runtimeBinary("hc");
	if (!binary) throw Error("Install Herdr Core (hc) to launch a session.");
	const p = Bun.spawnSync([binary, ...argv], { timeout: 10000 });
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
	const reply = JSON.parse(p.stdout.toString());
	if (!reply || typeof reply !== "object")
		throw Error("Herdr returned an invalid response.");
	return reply as T;
}
const terminalName = (token: string) =>
	`ki-${token.replaceAll("-", "").slice(0, 28)}`;
function lookup(row: Owner) {
	const term = hc(
		["get", "--json", row.address ?? terminalName(row.token)],
		true,
	);
	if (
		term &&
		(!["live", "finished"].includes(term.state) ||
			typeof term.address !== "string" ||
			!/^t[a-z0-9]+$/i.test(term.address) ||
			(row.address && term.address !== row.address))
	)
		throw Error(
			"Herdr did not confirm the owner terminal's address and state.",
		);
	if (term && term.labels?.["kiros-owner"] !== row.token)
		throw Error("Terminal ownership changed. Inspect Herdr before continuing.");
	return term;
}

export function ownerFinished(db: Database, id: string) {
	const session = owner(db, id);
	return session?.address && lookup(session)?.state !== "live" ? session : null;
}

export function retireFinishedOwners(
	db: Database,
	{
		id,
		workspace,
		status,
	}: { id: string; workspace: string | null; status: string },
) {
	const sessions = db
		.query<Owner & { retired: number }, [string]>(
			"SELECT * FROM owners WHERE objective=?",
		)
		.all(id);
	if (
		workspace &&
		(!sessions.some((s) => status === "stopped" || !s.retired) ||
			db.query("SELECT 1 FROM manual_starts WHERE objective=?").get(id))
	)
		throw Error("Kiros cannot verify that the owner left this checkout.");
	const roots = new Set<string>();
	for (const session of sessions) {
		if (!session.address || lookup(session)?.state !== "finished")
			throw Error("Kiros must confirm that the owner session has finished.");
		roots.add(session.address);
	}
	const workers = db
		.query<{ provider: string; address: string }, [string]>(
			"SELECT provider,address FROM workers WHERE objective=?",
		)
		.all(id);
	for (const worker of workers) {
		if (worker.provider !== "herdr")
			throw Error("Kiros cannot verify that the attached worker has finished.");
		roots.add(worker.address);
	}
	if (!roots.size) return;
	const terminals = hc<{
		terminals: TerminalNode[];
	}>(["ls", "--all", "--json"])?.terminals;
	if (!Array.isArray(terminals))
		throw Error("Herdr did not confirm worker status.");
	const byAddress = new Map(terminals.map((t) => [t.address, t]));
	if (byAddress.size !== terminals.length)
		throw Error("Herdr returned conflicting terminal addresses.");
	for (const root of roots)
		if (byAddress.get(root)?.state !== "finished")
			throw Error("Kiros must confirm that every worker has finished.");
	for (const terminal of terminals)
		if (
			terminal.state !== "finished" &&
			descendsFrom(terminal, roots, byAddress)
		)
			throw Error("A worker may still be running.");
	db.query("UPDATE owners SET retired=1 WHERE objective=? AND retired=0").run(
		id,
	);
}

export function retireOwners(db: Database, id: string, exceptToken = "") {
	const sessions = db
		.query<Owner, [string, string]>(
			"SELECT * FROM owners WHERE objective=? AND retired=0 AND token<>? ORDER BY rowid",
		)
		.all(id, exceptToken);
	for (const session of sessions) {
		const terminal =
			session.attempted || session.address ? lookup(session) : null;
		if (terminal?.state === "live") {
			if (
				!Array.isArray(terminal.argv) ||
				basename(terminal.argv[0] ?? "") !== session.runtime
			)
				throw Error(
					"The terminal no longer runs its Kiros owner. Inspect Herdr before continuing.",
				);
			if (process.env.HC_TERMINAL_ID === terminal.address)
				throw Error("Run this command from a separate terminal.");
			hc(["kill", "--json", terminal.address]);
			if (lookup({ ...session, address: terminal.address })?.state === "live")
				throw Error("Owner session is still running.");
		}
		db.query("UPDATE owners SET retired=1 WHERE token=?").run(session.token);
	}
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
	const message = `Kiros decision ${item.ref} changed. Run kiros show ${item.objective}. Follow the recorded decision. Resume only work that is no longer blocked.`;
	const receipt = sendTurn(db, item.objective, session, message);
	if (receipt.state === "sent")
		db.query(
			"UPDATE decision_wakes SET state='sent' WHERE ref=? AND revision=? AND outcome=?",
		).run(...key);
	if (receipt.state === "unavailable")
		db.query(
			"DELETE FROM decision_wakes WHERE ref=? AND revision=? AND outcome=?",
		).run(...key);
	return receipt;
}

function sendTurn(db: Database, id: string, session: Owner, message: string) {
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
		if (owner(db, id)?.token !== session.token)
			throw Error("The owner changed during notification.");
		const binary = runtimeBinary("hc");
		if (!binary) throw Error("Herdr Core is unavailable.");
		sending = true;
		const sent = Bun.spawnSync(
			[binary, "send", "--json", term.address, message],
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
		return { state: "sent" };
	} catch (error) {
		return {
			state: sending ? "unconfirmed" : "unavailable",
			reason: error instanceof Error ? error.message : String(error),
		};
	}
}

// Claim before sending: on an ambiguous receipt a retry must not start a second turn.
export function dispatchFollowUp(db: Database, f: FollowUp, workspace: string) {
	const claimed = db
		.query(
			"UPDATE follow_ups SET dispatch='unconfirmed' WHERE review=? AND dispatch='pending' AND answer IS NULL AND playbook IS NULL",
		)
		.run(f.review);
	if (!claimed.changes) return f;
	const session = owner(db, f.objective);
	let state: FollowUp["dispatch"] = "pending";
	let reason: string | undefined;
	try {
		const terminal = session && lookup(session);
		if (session && terminal?.state === "live") {
			const sent = sendTurn(
				db,
				f.objective,
				session,
				`${routingPrompt(session.runtime, f)}\n\n${prDeliveryInstructions} ${writingInstructions}`,
			);
			state =
				sent.state === "unavailable"
					? "pending"
					: sent.state === "sent"
						? "sent"
						: "unconfirmed";
			reason = sent.reason;
		} else {
			if (session?.attempted && !session.address && !terminal)
				throw Error(
					"Previous session launch is unconfirmed. Inspect Herdr before handoff.",
				);
			const transfer = session && {
				from: session.token,
				checkpoint: `Follow-up to review ${f.review}`,
			};
			launch(
				db,
				f.objective,
				workspace,
				session?.runtime,
				transfer ?? undefined,
			);
			state = "sent";
		}
	} catch (error) {
		reason = error instanceof Error ? error.message : String(error);
		if (owner(db, f.objective)?.token !== session?.token) state = "unconfirmed";
	}
	db.query(
		"UPDATE follow_ups SET dispatch=? WHERE review=? AND dispatch='unconfirmed'",
	).run(state, f.review);
	return { ...f, dispatch: state, reason };
}

export function launch(
	db: Database,
	id: string,
	workspace: string,
	runtime: unknown,
	transfer?: { from: string; checkpoint: string },
	verify?: () => void,
	kickoff?: string,
) {
	if (!runtimeBinary("hc"))
		throw Error(
			"Install Herdr Core (hc) to launch a session, or use objective.start with an existing agent.",
		);
	const isClosed = () =>
		db
			.query(
				"SELECT 1 FROM objectives WHERE id=? AND status IN ('done','stopped','deleted')",
			)
			.get(id);
	const closed = "Objective is closed. Cannot launch an owner.";
	const reserved = db
		.transaction(() => {
			if (isClosed()) throw Error(closed);
			verify?.();
			const current = owner(db, id);
			const selected =
				runtime ??
				current?.runtime ??
				(runtimeBinary("codex") ? "codex" : "claude");
			if (selected !== "codex" && selected !== "claude")
				throw Error("Choose codex or claude.");
			if (!runtimeBinary(selected))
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
			if (selected === "claude")
				db.query("INSERT INTO owner_sessions(token,session) VALUES(?,?)").run(
					token,
					randomUUID(),
				);
			return owner(db, id) as Owner;
		})
		.immediate();

	const modelArgs =
		reserved.runtime === "codex" && !reserved.address
			? ["--model", codexModel(db, id).model]
			: [];
	// Commit the dispatch claim before touching the terminal. An ambiguous launch can never spawn twice.
	const claimed = db
		.query("UPDATE owners SET attempted=1 WHERE token=? AND attempted=0")
		.run(reserved.token).changes;
	const launched = db
		.transaction(() => {
			if (isClosed()) {
				if (claimed)
					db.query("UPDATE owners SET attempted=0 WHERE token=?").run(
						reserved.token,
					);
				return null;
			}
			verify?.();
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
			if (reserved.previous) retireOwners(db, id, reserved.token);
			const follow = currentFollowUp(db, id);
			const reroute =
				follow && !follow.playbook
					? routingPrompt(reserved.runtime, follow)
					: "";
			const hasPlan = !!readPlan(db, id);
			const invocation =
				reroute || (!hasPlan ? routerInvocation(reserved.runtime) : "");
			const framing = reroute
				? ""
				: hasPlan
					? "Resume the recorded playbook and plan from objective.get. Locate its file with kiros playbook NAME or kiros skill NAME."
					: "Use the invoked poteto-mode skill and its runtime adapter to select the playbook unless the operator prescribed another workflow. Read the selected file with kiros playbook NAME or kiros skill NAME, then record its name with objective.plan.";
			const prompt = `${invocation ? `${invocation} ` : ""}You own Kiros objective ${id}. Run kiros show ${id} now in this checkout. Read the objective, context, current handoff checkpoint, practices and inbox. Read any private attachments in place (use image viewing for screenshots). Keep their contents out of patches, PRs and shareable reviews. Read the project memory index when listed and follow the links needed for this objective. Pass relevant guides to delegated workers. Follow the Kiros skill. ${framing} For a feature, architecture report, QA artifact or required delivery review, read the file printed by kiros skill kiros-feature-review during framing. Copy review-template.html from that skill directory, preserve its styles and fonts, and fill it in with evidence captured during verification. Use notify:false for routine notes. Publish the first task-specific steps together with a short objective title naming the outcome in the user's language. Record the kinds explicitly requested in the objective text as requestedDeliverables, and all planned kinds as deliverables in objective.plan. ${prDeliveryInstructions} Omit title on later plan revisions unless asked to rename the objective. Report step.start and step.done with evidence, scope decisions to affected steps, and continue independent work. Delegate as appropriate. Record routine objective progress directly. Investigate before asking. Before crossing an authorization boundary or taking a destructive or security-sensitive action, submit decision.ask and wait for a valid human answer on the affected work. Use decision.ask for human decisions with a stable key, owner, options and investigation. For avoidable setup or workflow blockers include the stable cause and proposed practice. If all work is blocked, run kiros wait for the objective and read kiros show when it returns. On a Kiros decision notification, read the current outcome and resume only eligible work. Inspect git status before editing.`;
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
				runtimeBinary(reserved.runtime) ?? reserved.runtime,
				...(reserved.runtime === "codex"
					? ["--no-daemon", "--yolo", ...modelArgs]
					: [
							"--dangerously-skip-permissions",
							...(reserved.session ? ["--session-id", reserved.session] : []),
							"--settings",
							JSON.stringify({
								hooks: {
									Stop: [
										{
											hooks: [
												{
													type: "command",
													command: `${JSON.stringify(runtimeBinary("kiros") ?? process.argv[1])} stop-guard ${id}`,
												},
											],
										},
									],
								},
							}),
						]),
				`${kickoff ?? prompt} ${writingInstructions}`,
			]);
			if (term?.state !== "live" || !/^t[a-z0-9]+$/i.test(term.address))
				throw Error(
					"Herdr did not confirm a live owner. Inspect Herdr before retrying.",
				);
			db.query("UPDATE owners SET address=? WHERE token=?").run(
				term.address,
				reserved.token,
			);
			if (reroute && follow)
				db.query("UPDATE follow_ups SET dispatch='sent' WHERE review=?").run(
					follow.review,
				);
			return owner(db, id);
		})
		.immediate();
	if (!launched) throw Error(closed);
	return launched;
}
