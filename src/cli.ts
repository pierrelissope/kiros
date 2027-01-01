#!/usr/bin/env bun
import { spawnSync } from "node:child_process";
import { readFileSync, watch } from "node:fs";
import { basename, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { Kiros, type Request } from "./core";
import { claudeRouting } from "./follow-up";
import { sharedInbox } from "./inbox";
import type { metrics } from "./learning";
import type { PlanView } from "./plan";
import type { Practices } from "./project";
import { markdown, type Review, reviewPath } from "./review";
import { serve } from "./server";
import { checkForAutomaticUpdate, followWebUpdates, update } from "./update";
import { webPort } from "./web";
import { launchWeb } from "./web-workspaces";
import { bugFixGuide, canShareBugFix, shareBugFix } from "./workflows";

const workflowMethods = new Set([
	"objective.requeue",
	"request.submit",
	"request.list",
	"request.get",
	"request.launch",
	"request.completeTriage",
	"request.route",
	"request.admit",
	"initiative.propose",
	"initiative.approve",
	"initiative.begin",
	"initiative.list",
	"initiative.get",
	"initiative.events",
	"initiative.advance",
	"initiative.qaAuthorize",
	"initiative.qa",
	"initiative.qaStatus",
	"initiative.correct",
	"dispatch.status",
	"dispatch.configure",
	"dispatch.enqueue",
	"dispatch.run",
	"dispatch.reconcile",
	"review.policy",
	"review.configure",
	"review.assign",
	"review.launch",
	"review.checkout",
	"review.status",
	"review.submit",
	"review.list",
	"review.respond",
	"review.arbitrate",
	"review.correct",
	"review.resume",
	"feedback.get",
	"feedback.list",
	"feedback.save",
	"feedback.submit",
]);

const help = `Kiros · a local software factory

  From objectives to verified software.
  Run kiros install-skills to get started, then configure the project
  with Claude Code or Codex. Run kiros web to submit work and review results.

Open the project
  kiros web [--port PORT]       Submit work, answer questions and review results locally

Submit and track work
  kiros add "objective" [pr patch report artifact ...] [--id ID] [--source ID] [--after ID | --done ID | --merged ID | --integrated ID | --signal ID NAME] ...
  kiros run ID [codex|claude]     Launch the main agent in its checkout
  kiros list                    List objectives
  kiros show ID                 Read state, notes and result versions
  kiros depend ID [--after ID | --done ID | --merged ID | --integrated ID | --signal ID NAME] ...   Replace the requirements for starting a queued objective
  kiros context ID "text" [--notify] [--priority P] [--key KEY]   Add information for its workers
  kiros stop ID                 Stop work and keep the objective for inspection
  kiros delete ID               Remove a queued, stopped or done objective from Kiros

Make decisions
  kiros inbox                   Show pending items across local repositories
  kiros [-C REPO] answer REF "answer" [REVISION] [--custom]   Use --custom to answer in your own words
  kiros reject REF "reason" [REVISION]
  kiros renew REF REVISION [EXPIRY]

Review and accept results
  kiros review ID [REVIEW]               Read the result and see which checks passed
  kiros follow-up ID REVIEW "request"   Request changes to a saved result
  kiros complete ID REVIEW      Accept the verified review and mark the objective done
  kiros patch ID                Write the verified patch to stdout
  kiros publish ID              Open or update a verified GitHub draft PR

Configure Kiros
  kiros update [--auto | --no-auto]  Update Kiros or toggle automatic updates for the CLI and web server (alias: upgrade)
  kiros setup [--local | --versioned | --share-bug-fix]  Configure project practices
  kiros private-practice list
  kiros private-practice add "TEXT"
  kiros private-practice update ID REVISION "TEXT"
  kiros private-practice delete ID REVISION
  kiros codex-model show [ID] | set MODEL [ID] | reset [ID]
  kiros risk-policy show
  kiros risk-policy set PREVIOUS.json POLICY.json

Work on an objective
  kiros start ID                Get the objective checkout and practices
  kiros plan ID FILE            Set the playbook or update the steps from a JSON file
  kiros step ID STEP            Mark a step in progress
  kiros done ID STEP "evidence"  Record how you verified the step
  kiros wait ID [STEP]          Wait until work can proceed
  kiros signal ID NAME "evidence"
  kiros friction --causes       Look up existing cause IDs and suggested practices as JSON
  kiros ask ID CATEGORY PRIORITY "question" "evidence" ["recommendation"] [--blocks STEP] [--option TEXT] [--key KEY] [--owner NAME] [--cause ID --practice TEXT] [--expires DATE]
  kiros note ID "text" [--kind KIND] [--notify] [--priority P] [--key KEY] [--category C] [--cause ID --practice TEXT]   Record feedback, e.g. --kind friction
  kiros finish ID FILE [--html FILE] [--merge-proof FILE] [--as KIND]... [--report FILE | --artifact FILE]... [--check COMMAND]   Verify the committed work and save a review

Coordinate agents
  kiros handoff ID RUNTIME "checkpoint"
  kiros attach ID NAME PROVIDER ADDRESS
  kiros detach ID NAME
  kiros open ID [NAME]            Connect to a linked Herdr terminal or web UI

Improve project practices
  kiros friction                List friction notes grouped by description
  kiros propose ID "practice" [--key KEY] [--evidence TEXT]
  kiros applied REF COMMIT      Record the integrated fix for a measured cause
  kiros improvements             Show recurrence before and after adoption

Manage pull requests
  kiros merge ID PR METHOD      Try to merge a verified PR (merge, squash, rebase)
  kiros merge-history ID        Read the project's PR merge attempts for the objective
  kiros merge-outcome ID ATTEMPT reverted|reworked EVIDENCE

Build integrations
  kiros api                     Read one JSON request from stdin
  kiros workflow [METHOD [FILE|-]]  List workflow methods or run one with JSON parameters
  kiros initiative-wait ID [AFTER]  Wait for the next scoped initiative events
  kiros serve                   Serve the same API on a local Unix socket

Skills and playbooks
  kiros skill [NAME]             List bundled skills or print a skill file path
  kiros playbook [NAME]          List playbooks or print the resolved file path
  kiros install-skills          Enable the Kiros skills for Codex and Claude Code`;

// Shared by every command that takes `--flag value` pairs.
function flagParams(
	rest: string[],
	names: Record<string, string>,
	booleans: Record<string, string> = {},
) {
	const fields: Record<string, string | boolean> = {};
	while (rest.length) {
		const flag = rest.shift() as string;
		if (Object.hasOwn(booleans, flag)) {
			fields[booleans[flag]] = true;
			continue;
		}
		if (!Object.hasOwn(names, flag)) throw Error(`Unknown option: ${flag}`);
		const value = rest.shift();
		if (!value) throw Error(`Missing value for ${flag}`);
		fields[names[flag]] = value;
	}
	return fields;
}

// `--after ID`, `--integrated ID` and `--signal ID NAME` become prerequisites.
function prerequisites(rest: string[]) {
	const waitsFor = [];
	while (rest.length) {
		const flag = rest.shift();
		const parent = rest.shift();
		if (flag === "--signal" && parent && rest[0]) {
			waitsFor.push({ id: parent, when: `signal:${rest.shift()}` });
			continue;
		}
		if (
			!flag ||
			!["--after", "--done", "--merged", "--integrated"].includes(flag) ||
			!parent
		)
			throw Error(
				"Expected --after ID, --done ID, --merged ID, --integrated ID or --signal ID NAME.",
			);
		waitsFor.push({
			id: parent,
			when: flag === "--after" ? "ready" : flag.slice(2),
		});
	}
	return waitsFor;
}

function storageMessage(storage: string) {
	return storage === "local"
		? "Git ignores .kiros/. Kiros copies it into new objective worktrees and verification checkouts."
		: "Commit .kiros/ to share its practices and guides through Git.";
}

async function setup(core: Kiros, flag?: string) {
	const { root, practices, storage } = core.call({
		method: "project.inspect",
	}) as {
		root: string;
		practices: Practices;
		storage: string;
	};
	if (flag === "--share-bug-fix") {
		if (storage !== "git" || !(await shareBugFix(root)))
			throw Error(
				`Cannot create .kiros/${bugFixGuide}. Use Git storage and a new, unignored file.`,
			);
		console.log(
			`Created .kiros/${bugFixGuide}. Commit it to share the playbook.`,
		);
		return;
	}
	if (flag) {
		const mode = flag === "--local" ? "local" : "git";
		core.call({
			method: "project.configure",
			params: { practices, storage: mode },
		});
		console.log(storageMessage(mode));
		return;
	}
	console.log(`Configure Kiros for ${root}`);
	const input = createInterface({
		input: process.stdin,
		output: process.stdout,
	});
	try {
		async function ask(label: string, value: string) {
			return (
				(await input.question(`${label} [${value || "none"}] `)).trim() || value
			);
		}
		const mode = await ask(
			"Store .kiros/ in Git or keep it local? (git/local)",
			storage,
		);
		if (mode !== "git" && mode !== "local")
			throw Error("Choose git or local storage.");
		console.log(`Current checks: ${practices.checks.join(", ") || "none"}`);
		const action = await ask("Checks (keep, replace, clear)", "keep");
		let checks = practices.checks;
		if (action === "clear") checks = [];
		else if (action === "replace") {
			checks = [];
			for (;;) {
				const check = (
					await input.question("Check command (Enter to finish): ")
				).trim();
				if (!check) break;
				checks.push(check);
			}
		} else if (action !== "keep") throw Error("Choose keep, replace or clear.");
		const instructions = await ask("Working practices", practices.instructions);
		const auto = await ask(
			"Routine decision categories the agent may settle (comma-separated, or none)",
			practices.autoDecide?.join(", ") || "none",
		);
		const autoDecide =
			auto === "none"
				? []
				: auto
						.split(",")
						.map((x) => x.trim())
						.filter(Boolean);
		const proposed = {
			...practices,
			checks,
			instructions,
			autoDecide,
		};
		console.log(
			`Checks: ${checks.join(", ") || "none"}\nPractices: ${instructions}\nAutomatic routine decisions: ${autoDecide.join(", ") || "none"}`,
		);
		if (
			(
				await ask(
					"Save project practices and initialize .kiros/README.md if missing? (y/n)",
					"y",
				)
			).toLowerCase() === "y"
		) {
			core.call({
				method: "project.configure",
				params: { practices: proposed, previous: practices, storage: mode },
			});
			console.log(storageMessage(mode));
			if (
				mode === "git" &&
				canShareBugFix(root) &&
				(
					await ask(
						`Copy the bundled bug-fix method to .kiros/${bugFixGuide} for Git sharing? (y/n)`,
						"n",
					)
				).toLowerCase() === "y" &&
				(await shareBugFix(root))
			) {
				console.log(
					`Created .kiros/${bugFixGuide}. Commit it to share the playbook.`,
				);
			}
		}
	} finally {
		input.close();
	}
}

async function main() {
	const argv = process.argv.slice(2);
	if (argv[0] === "-C") {
		if (!argv[1]) throw Error("Usage: kiros -C REPO COMMAND");
		process.chdir(argv[1]);
		argv.splice(0, 2);
	}
	const [cmd, ...args] = argv;
	if (cmd === "update" || cmd === "upgrade") return update(args);
	if (cmd !== "install-skills") checkForAutomaticUpdate();
	if (cmd === "inbox") {
		const { items, unavailable } = sharedInbox();
		for (const i of items) {
			console.log(
				`[${i.priority}] ${i.kind} · ${i.objective} · ${i.repo}\n  ${i.text}\n  ${i.ref}`,
			);
			if (i.evidence !== "Unspecified")
				console.log(`  Evidence: ${i.evidence}`);
			if (i.kind === "decision")
				console.log(
					`  Owner: ${i.owner} · ${i.status} · revision ${i.revision}${i.options.length ? ` · Options: ${i.options.join(" / ")}` : ""}${i.reason ? ` · ${i.reason}` : ""}`,
				);
			if (i.blocks.length)
				console.log(`  Blocks steps: ${i.blocks.join(", ")}`);
			if (i.recommendation) console.log(`  Suggested: ${i.recommendation}`);
		}
		if (!items.length)
			console.log("No pending items in available repositories.");
		for (const repo of unavailable)
			console.error(`Unavailable repository: ${repo}`);
		return;
	}
	if (cmd === "skill" || cmd === "playbook" || cmd === "install-skills") {
		const { installSkills, workflows } = await import("./workflows");
		if (cmd === "install-skills") return installSkills();
		console.log(await workflows(cmd, args));
		return;
	}
	if (cmd === "--help" || cmd === "help" || cmd === "-h") {
		console.log(help);
		return;
	}
	if (cmd === "--version") {
		console.log("3.0.0-alpha.1");
		return;
	}
	const core = new Kiros(process.cwd());
	try {
		if (cmd === "setup" || !cmd) {
			if (args.length) {
				if (
					args.length !== 1 ||
					!["--local", "--versioned", "--share-bug-fix"].includes(args[0])
				)
					throw Error(
						"Usage: kiros setup [--local | --versioned | --share-bug-fix]",
					);
				return await setup(core, args[0]);
			}
			if (!process.stdin.isTTY) {
				console.log(help);
				if (cmd)
					throw Error(
						"Use project.configure through kiros api for scripted setup.",
					);
				return;
			}
			if (
				!cmd &&
				(core.call({ method: "project.inspect" }) as { configured: boolean })
					.configured
			) {
				console.log(help);
				return;
			}
			await setup(core);
			return;
		}
		if (cmd === "serve" || cmd === "web") {
			const listener =
				cmd === "web" ? await launchWeb(core, webPort(args)) : serve(core);
			const { server } = listener;
			if (!server) return console.log(listener.address);
			if ("address" in listener) followWebUpdates(server);
			console.log("address" in listener ? listener.address : listener.unix);
			await new Promise<void>((resolve) => {
				const stop = () => {
					server.stop(true);
					if ("projects" in listener) listener.projects?.close();
					resolve();
				};
				process.once("SIGINT", stop);
				process.once("SIGTERM", stop);
			});
			return;
		}
		const id = args[0];
		if (cmd === "stop-guard") {
			// Claude Code Stop hook. Nudge an owner that ends its turn before recording a plan.
			try {
				const input = JSON.parse((await Bun.stdin.text()) || "{}");
				const { phase, plan, workflowRole } = core.call({
					method: "objective.get",
					params: { id },
				}) as { phase: string; plan: PlanView | null; workflowRole?: string };
				if (workflowRole) return;
				const unstarted =
					phase === "executing" &&
					plan?.steps.some((step) => step.state === "ready") &&
					!plan.steps.some((step) => step.started);
				if (
					!input.stop_hook_active &&
					(phase === "framing" || phase === "routing" || unstarted)
				)
					console.log(
						JSON.stringify({
							decision: "block",
							reason: unstarted
								? `Read kiros show ${id}. Start the first eligible step with step.start before working, or record the blocker with decision.ask.`
								: `Kiros objective ${id} is still in ${phase}. Read kiros show ${id}. ${claudeRouting} For follow-ups include followUpOf and the current revision in objective.plan.`,
						}),
					);
			} catch {}
			return;
		}
		let request: Request;
		switch (cmd) {
			case "workflow": {
				if (!id) {
					console.log([...workflowMethods].sort().join("\n"));
					return;
				}
				if (!workflowMethods.has(id) || args.length > 2)
					throw Error(
						"Run kiros workflow to list methods. Pass at most one JSON file or -.",
					);
				const file = args[1];
				const params =
					file === undefined
						? {}
						: JSON.parse(
								file === "-"
									? await Bun.stdin.text()
									: readFileSync(file, "utf8"),
							);
				if (!params || Array.isArray(params) || typeof params !== "object")
					throw Error("Expected a JSON parameter object.");
				request = { method: id, params };
				break;
			}
			case "api":
				request = JSON.parse(await Bun.stdin.text());
				break;
			case "risk-policy": {
				const [action, previous, policy] = args;
				if (action === "show" && args.length === 1)
					request = { method: "project.riskPolicy" };
				else if (action === "set" && args.length === 3)
					request = {
						method: "project.setRiskPolicy",
						params: {
							previous: JSON.parse(readFileSync(previous, "utf8")),
							policy: JSON.parse(readFileSync(policy, "utf8")),
						},
					};
				else
					throw Error(
						"Usage: kiros risk-policy show | set PREVIOUS.json POLICY.json",
					);
				break;
			}
			case "private-practice": {
				const [action, first, revision, text] = args;
				if (action === "list" && args.length === 1) {
					request = { method: "project.privatePractice.list" };
				} else if (action === "add" && args.length === 2) {
					request = {
						method: "project.privatePractice.add",
						params: { text: first },
					};
				} else if (
					((action === "update" && args.length === 4) ||
						(action === "delete" && args.length === 3)) &&
					/^\d+$/.test(first) &&
					/^\d+$/.test(revision)
				) {
					request = {
						method: `project.privatePractice.${action}`,
						params: { id: Number(first), revision: Number(revision), text },
					};
				} else {
					throw Error(
						'Usage: kiros private-practice list | add "TEXT" | update ID REVISION "TEXT" | delete ID REVISION',
					);
				}
				break;
			}
			case "add": {
				const rest = args.slice(1);
				const deliverables = [];
				const fields: Record<string, string> = {};
				while (rest.length && !rest[0].startsWith("--"))
					deliverables.push(rest.shift());
				const flags: string[] = [];
				while (rest.length) {
					const flag = rest[0];
					if (flag === "--id" || flag === "--source") {
						rest.shift();
						const value = rest.shift();
						if (!value) throw Error(`Missing value for ${flag}`);
						fields[flag.slice(2)] = value;
					} else flags.push(rest.shift() as string);
				}
				const waitsFor = prerequisites(flags);
				request = {
					method: "objective.add",
					params: { intent: id, deliverables, waitsFor, ...fields },
				};
				break;
			}
			case "plan": {
				if (!args[1]) throw Error("Usage: kiros plan ID FILE");
				const input = JSON.parse(readFileSync(args[1], "utf8"));
				request = { method: "objective.plan", params: { ...input, id } };
				break;
			}
			case "step":
			case "done":
				request = {
					method: cmd === "step" ? "step.start" : "step.done",
					params: { id, step: args[1], evidence: args[2] },
				};
				break;
			case "initiative-wait": {
				const after = args[1] === undefined ? 0 : Number(args[1]);
				await new Promise<void>((resolve, reject) => {
					const stop = () => {
						watcher.close();
						clearInterval(reconcile);
					};
					const read = () => {
						try {
							const events = core.call({
								method: "initiative.events",
								params: { id, after },
							}) as unknown[];
							if (!events.length) return;
							stop();
							console.log(JSON.stringify(events));
							resolve();
						} catch (error) {
							stop();
							reject(error);
						}
					};
					const watcher = watch(join(core.state, "core.sqlite3-wal"), read);
					watcher.on("error", () => watcher.close());
					const reconcile = setInterval(read, 1000);
					read();
				});
				return;
			}
			case "wait": {
				core.enablePullRequestRefresh(false);
				for (;;) {
					const gate = core.call({
						method: "objective.gate",
						params: { id, step: args[1] },
					}) as { open: boolean; reasons: string[] };
					if (gate.open) {
						console.log("Ready to proceed.");
						return;
					}
					if (process.stdout.isTTY)
						process.stdout.write(`\rWaiting: ${gate.reasons.join("; ")}\x1b[K`);
					await Bun.sleep(1000);
				}
			}
			case "detach":
				request = { method: "worker.detach", params: { id, name: args[1] } };
				break;
			case "ask": {
				const rest = args.slice(5);
				const recommendation =
					rest[0] && !rest[0].startsWith("--") ? rest.shift() : undefined;
				const blocks: string[] = [],
					options: string[] = [];
				const fields: Record<string, string | boolean> = {};
				while (rest.length) {
					const flag = rest[0];
					if (flag === "--blocks" || flag === "--option") {
						rest.shift();
						const value = rest.shift();
						if (!value) throw Error(`Missing value for ${flag}`);
						(flag === "--blocks" ? blocks : options).push(value);
					} else
						Object.assign(
							fields,
							flagParams(rest.splice(0, 2), {
								"--key": "key",
								"--owner": "owner",
								"--cause": "cause",
								"--practice": "practice",
								"--expires": "expiresAt",
							}),
						);
				}
				request = {
					method: "decision.ask",
					params: {
						id,
						category: args[1],
						priority: args[2],
						text: args[3],
						evidence: args[4],
						recommendation,
						blocks,
						...fields,
						options: options.length ? options : undefined,
					},
				};
				break;
			}
			case "propose":
				request = {
					method: "improvement.propose",
					params: {
						id,
						text: args[1],
						...flagParams(args.slice(2), {
							"--key": "key",
							"--evidence": "evidence",
						}),
					},
				};
				break;
			case "note":
				request = {
					method: "objective.note",
					params: {
						id,
						text: args[1],
						...flagParams(
							args.slice(2),
							{
								"--kind": "kind",
								"--priority": "priority",
								"--key": "key",
								"--category": "category",
								"--cause": "cause",
								"--practice": "practice",
							},
							{ "--notify": "notify" },
						),
					},
				};
				break;
			case "depend":
				request = {
					method: "objective.dependencies",
					params: { id, waitsFor: prerequisites(args.slice(1)) },
				};
				break;
			case "friction":
				if (args.length > 1 || (args.length && args[0] !== "--causes"))
					throw Error("Usage: kiros friction [--causes]");
				request = args.length
					? { method: "improvement.causes" }
					: { method: "improvement.list" };
				break;
			case "signal":
				request = {
					method: "objective.signal",
					params: { id, name: args[1], evidence: args[2] },
				};
				break;
			case "context":
				request = {
					method: "objective.context",
					params: {
						id,
						text: args[1],
						...flagParams(
							args.slice(2),
							{ "--priority": "priority", "--key": "key" },
							{ "--notify": "notify" },
						),
					},
				};
				break;
			case "applied":
				request = {
					method: "inbox.resolve",
					params: { ref: id, answer: "implemented", commit: args[1] },
				};
				break;
			case "improvements":
				request = { method: "improvement.metrics" };
				break;
			case "renew":
				request = {
					method: "decision.renew",
					params: { ref: id, revision: Number(args[1]), expiresAt: args[2] },
				};
				break;
			case "reject":
			case "answer": {
				const tail = args.slice(2);
				const custom = cmd === "answer" && tail.at(-1) === "--custom";
				if (custom) tail.pop();
				if (
					!args[1] ||
					(cmd === "answer" && args[1] === "--custom" && !custom) ||
					tail.length > 1 ||
					(tail.length && !/^\d+$/.test(tail[0]))
				)
					throw Error(
						`Usage: kiros ${cmd} REF "text" [REVISION]${cmd === "answer" ? " [--custom]" : ""}`,
					);
				request = {
					method: "inbox.resolve",
					params: {
						ref: id,
						answer: args[1],
						outcome: cmd === "reject" ? "rejected" : undefined,
						revision: tail.length ? Number(tail[0]) : undefined,
						custom: custom || undefined,
					},
				};
				break;
			}
			case "attach":
				request = {
					method: "worker.attach",
					params: { id, name: args[1], provider: args[2], address: args[3] },
				};
				break;
			case "codex-model": {
				const action = args[0];
				const size = action === "set" ? 2 : 1;
				if (
					!["show", "set", "reset"].includes(action) ||
					args.length < size ||
					args.length > size + 1
				)
					throw Error(
						"Usage: kiros codex-model show [ID] | set MODEL [ID] | reset [ID]",
					);
				request =
					action === "show"
						? { method: "codexModel.get", params: { id: args[1] } }
						: {
								method: "codexModel.set",
								params: {
									id: args[size],
									model: action === "reset" ? null : args[1],
								},
							};
				break;
			}
			case "run":
				request = { method: "objective.run", params: { id, runtime: args[1] } };
				break;
			case "stop":
			case "delete":
				if (args.length !== 1) throw Error(`Usage: kiros ${cmd} ID`);
				request = {
					method: cmd === "stop" ? "objective.stop" : "objective.delete",
					params: { id },
				};
				break;
			case "complete":
				if (args.length !== 2) throw Error("Usage: kiros complete ID REVIEW");
				request = {
					method: "objective.complete",
					params: { id, review: Number(args[1]) },
				};
				break;
			case "follow-up":
				if (args.length !== 3)
					throw Error('Usage: kiros follow-up ID REVIEW "request"');
				request = {
					method: "objective.followUp",
					params: { id, review: Number(args[1]), text: args[2] },
				};
				break;
			case "handoff": {
				const view = core.call({ method: "objective.get", params: { id } }) as {
					owner: { token: string } | null;
				};
				if (!view.owner) throw Error("Start the owner with kiros run first.");
				request = {
					method: "objective.handoff",
					params: {
						id,
						runtime: args[1],
						checkpoint: args[2],
						from: view.owner.token,
					},
				};
				break;
			}
			case "open": {
				const row = core.call({ method: "objective.get", params: { id } }) as {
					workers: { name: string; provider: string; address: string }[];
					owner: { address: string | null } | null;
				};
				const worker = args[1]
					? row.workers.find((w) => w.name === args[1])
					: row.owner?.address
						? { provider: "herdr", address: row.owner.address }
						: null;
				if (!worker)
					throw Error(
						"Unknown worker. Use kiros show ID to list attached workers.",
					);
				if (worker.provider !== "web" && worker.provider !== "herdr") {
					console.log(`${worker.provider}: ${worker.address}`);
					return;
				}
				const app =
					worker.provider === "herdr"
						? "hc"
						: process.platform === "darwin"
							? "open"
							: "xdg-open";
				const proc = spawnSync(
					app,
					worker.provider === "herdr"
						? ["attach", worker.address]
						: [worker.address],
					{ stdio: "inherit" },
				);
				if (proc.error) throw proc.error;
				if (proc.status !== 0) throw Error("Could not open this worker.");
				return;
			}
			case "list":
				request = { method: "objective.list" };
				break;
			case "show":
				request = { method: "objective.get", params: { id } };
				break;
			case "start":
				if (args.length !== 1)
					throw Error(
						"kiros start only prepares the checkout. To launch an agent, use kiros run ID codex|claude.",
					);
				request = { method: "objective.start", params: { id } };
				break;
			case "finish": {
				if (!args[1]) throw Error("Usage: kiros finish ID FILE [--html FILE]");
				const checks: string[] = [];
				let htmlFile: string | undefined;
				let proofFile: string | undefined;
				const deliverables: (
					| string
					| { kind: string; title: string; body: string }
				)[] = [];
				for (let index = 2; index < args.length; index += 2) {
					const value = args[index + 1];
					if (!value) throw Error(`Expected a value after ${args[index]}`);
					if (args[index] === "--as") deliverables.push(value);
					else if (args[index] === "--report" || args[index] === "--artifact")
						deliverables.push({
							kind: args[index].slice(2),
							title: basename(value),
							body: readFileSync(value, "utf8"),
						});
					else if (args[index] === "--check") checks.push(value);
					else if (args[index] === "--html") htmlFile = value;
					else if (args[index] === "--merge-proof") proofFile = value;
					else
						throw Error(
							"Expected --html FILE, --merge-proof FILE, --as KIND, --report FILE, --artifact FILE or --check COMMAND.",
						);
				}
				request = {
					method: "objective.finish",
					params: {
						id,
						body: readFileSync(args[1], "utf8"),
						html:
							htmlFile === undefined
								? undefined
								: readFileSync(htmlFile, "utf8"),
						mergeProof:
							proofFile === undefined
								? undefined
								: JSON.parse(readFileSync(proofFile, "utf8")),
						deliverables: deliverables.length ? deliverables : undefined,
						checks,
					},
				};
				break;
			}
			case "review":
			case "patch":
				request = {
					method: "result.get",
					params: {
						id,
						number: cmd === "review" && args[1] ? Number(args[1]) : undefined,
					},
				};
				break;
			case "publish":
				request = { method: "result.publish", params: { id } };
				break;
			case "merge":
				if (args.length !== 3 || !/^\d+$/.test(args[1]))
					throw Error("Usage: kiros merge ID PR METHOD");
				request = {
					method: "result.merge",
					params: { id, number: Number(args[1]), method: args[2] },
				};
				break;
			case "merge-history":
				if (args.length !== 1) throw Error("Usage: kiros merge-history ID");
				request = { method: "result.mergeHistory", params: { id } };
				break;
			case "merge-outcome":
				if (args.length !== 4 || !/^\d+$/.test(args[1]))
					throw Error(
						"Usage: kiros merge-outcome ID ATTEMPT reverted|reworked EVIDENCE",
					);
				request = {
					method: "result.recordMergeOutcome",
					params: {
						id,
						attempt: Number(args[1]),
						outcome: args[2],
						evidence: args[3],
					},
				};
				break;
			default:
				throw Error(help);
		}
		const result = core.call(request);
		if (cmd === "review") {
			const review = result as Review;
			process.stdout.write(markdown(review));
			if (review.risk) {
				const { reasons, disposition, policy } = review.risk;
				console.log(
					`\n## ${disposition === "auto-merge-eligible" ? "Eligible for automatic merge" : "Human review required"}\n\n` +
						reasons.map((reason) => `- ${JSON.stringify(reason)}`).join("\n") +
						`\n\nPolicy: ${JSON.stringify(policy)}\nGitHub merge conditions are evaluated separately.`,
				);
			}
			if (review.html)
				console.log(
					`\nHTML review: run kiros web in this repository. Replace the final slash in the printed project URL with ${reviewPath(id, review.number)}`,
				);
		} else if (cmd === "patch") {
			const { patch, patchEncoding } = result as Review;
			process.stdout.write(Buffer.from(patch, patchEncoding));
		} else if (cmd === "list") {
			const rows = result as {
				id: string;
				status: string;
				title: string;
				phase: string;
				progress: { done: number; total: number } | null;
			}[];
			console.log(
				rows
					.map(
						(r) =>
							`${r.id}  ${r.phase}${r.progress?.total ? ` · ${r.progress.done}/${r.progress.total} steps` : ""}  ${r.title}`,
					)
					.join("\n") || "No objectives yet.",
			);
		} else if (cmd === "delete") {
			console.log(`Deleted objective ${id}.`);
		} else if (cmd === "finish") {
			const review = result as Review;
			console.log(
				"Saved result " +
					review.number +
					" for " +
					id +
					". Run kiros review " +
					id,
			);
			if (review.checks.some((c) => !c.passed)) process.exitCode = 1;
		} else if (cmd === "follow-up") {
			const f = result as { review: number; dispatch: string; reason?: string };
			console.log(
				`Follow-up to review ${f.review}: ${f.dispatch}${f.reason ? ` · ${f.reason}` : ""}`,
			);
			if (f.dispatch !== "sent") process.exitCode = 1;
		} else if (cmd === "merge") {
			console.log(JSON.stringify(result));
			if (
				!["merged", "already-merged", "would-merge"].includes(
					(result as { status: string }).status,
				)
			)
				process.exitCode = 1;
		} else if (
			cmd === "workflow" ||
			cmd === "api" ||
			request.method === "improvement.causes" ||
			cmd === "private-practice" ||
			cmd === "codex-model" ||
			cmd === "risk-policy" ||
			cmd === "merge-history" ||
			cmd === "merge-outcome"
		)
			console.log(JSON.stringify(result));
		else if (cmd === "friction") {
			const rows = result as {
				text: string;
				occurrences: number;
				objectives: string;
			}[];
			console.log(
				rows
					.map((r) => `${r.occurrences}×  ${r.text}  (${r.objectives})`)
					.join("\n") || "No friction recorded.",
			);
		} else if (cmd === "depend") {
			const gate = result as { open: boolean; reasons: string[] };
			console.log(
				gate.open ? "Ready to proceed." : `Waiting: ${gate.reasons.join("; ")}`,
			);
		} else if (cmd === "run" || cmd === "handoff") {
			const session = result as { runtime: string; address: string };
			console.log(`${session.runtime} · ${session.address}
Connect with kiros open ${id}`);
		} else if (cmd === "signal") console.log(`Recorded signal ${args[1]}.`);
		else if (cmd === "ask" || cmd === "propose") {
			const item = result as { ref: string; answer: string | null };
			console.log(
				`${item.ref}  ${item.answer ?? "Waiting for your decision."}`,
			);
		} else if (["answer", "reject", "renew", "applied"].includes(cmd)) {
			const item = result as {
				status: string;
				answer: string | null;
				revision: number;
				notification?: { state: string; reason?: string };
			};
			console.log(
				`${item.status} · revision ${item.revision}${item.answer ? ` · ${item.answer}` : ""}`,
			);
			if (item.notification?.state === "sent") console.log("Owner notified.");
			else if (item.notification?.state === "no_owner")
				console.log("No owner session to notify.");
			else if (
				item.notification &&
				["unavailable", "unconfirmed"].includes(item.notification.state)
			)
				console.error(
					`Decision saved. ${item.notification.state === "unavailable" ? "Kiros could not notify the owner." : "Kiros could not confirm delivery to the owner."} ${item.notification.reason ?? "Check the owner's terminal."}`,
				);
		} else if (cmd === "improvements") {
			const groups = result as ReturnType<typeof metrics>;
			if (!groups.length) console.log("No recurring causes yet.");
			for (const g of groups) {
				console.log(`${g.playbook} · ${g.cause} · ${g.adoption ?? "proposed"}
  ${g.practice} · ${g.proposal}`);
				for (const [phase, sample] of [
					["Before", g.before],
					["After", g.after],
				] as const) {
					const rate =
						sample.rate === null
							? "no eligible runs"
							: `${sample.affected.length}/${sample.eligible} (${Math.round(100 * sample.rate)}%)`;
					console.log(
						`  ${phase}: ${rate}${sample.affected.length ? ` · ${sample.affected.map((id) => `kiros show ${id}`).join(", ")}` : ""}`,
					);
				}
			}
		} else if (cmd === "publish") console.log((result as { url: string }).url);
		else {
			const row = result as {
				id: string;
				title: string;
				intent: string;
				deliverables: string[];
				status: string;
				workspace: string | null;
				memory: string | null;
				practices: Practices | null;
				gate: { reasons: string[] };
				phase: string;
				plan: PlanView | null;
				signals: { name: string; evidence: string }[];
				owner: {
					runtime: string;
					address: string | null;
					checkpoint: string;
				} | null;
				files?: { id: string; name: string; path?: string }[];
				workers: { name: string; provider: string; address: string }[];
				inbox: {
					ref: string;
					kind: string;
					text: string;
					priority: string;
					evidence: string;
					recommendation: string;
					answer: string | null;
					status: string;
					owner: string;
					options: string[];
					reason?: string;
					revision: number;
				}[];
				notes: { kind: string; text: string }[];
				followUp: {
					review: number;
					text: string;
					playbook: string | null;
					answer: number | null;
				} | null;
				results: { number: number }[];
			};
			if (
				cmd === "context" &&
				row.inbox.some(
					(item) => item.kind === "decision" && item.status === "pending",
				)
			)
				console.log("Context saved. Open decisions still need an answer.");
			console.log(`${row.id}  ${row.phase}  ${row.title}
Deliverables: ${row.deliverables.join(", ") || "open"}`);
			if (row.title !== row.intent) console.log(`Request: ${row.intent}`);
			if (row.followUp)
				console.log(
					`Follow-up to review ${row.followUp.review}: ${row.followUp.text} · ${row.followUp.playbook ?? "awaiting poteto-mode"}`,
				);
			if (row.plan) {
				console.log(
					`Playbook: ${row.plan.playbook} · ${row.plan.done}/${row.plan.steps.length} steps`,
				);
				for (const step of row.plan.steps) {
					const detail = [
						...step.waitingFor.map((id) => `needs ${id}`),
						...step.decisions.map((ref) => `decision ${ref}`),
						step.evidence,
					]
						.filter(Boolean)
						.join(" · ");
					console.log(
						`  [${step.state}] ${step.id} · ${step.title}${detail ? ` · ${detail}` : ""}`,
					);
				}
			}
			if (row.owner)
				console.log(`Owner: ${row.owner.runtime} · ${row.owner.address ?? "launch pending"}
Checkpoint: ${row.owner.checkpoint || "initial session"}`);
			if (row.workspace) console.log(`Checkout: ${row.workspace}`);
			if (row.memory) console.log(`Project memory: ${row.memory}`);
			if (row.practices)
				console.log(`Practices: ${row.practices.instructions}
Checks: ${row.practices.checks.join(", ") || "none"}`);
			if (row.status !== "stopped")
				for (const reason of row.gate.reasons)
					console.log(`Waiting: ${reason}`);
			for (const w of row.workers)
				console.log(`Worker: ${w.name} · ${w.provider} · ${w.address}`);
			for (const signal of row.signals)
				console.log(`Signal: ${signal.name} · ${signal.evidence}`);
			for (const item of row.inbox) {
				console.log(
					`[${item.priority}] ${item.kind} ${item.ref}: ${item.text} → ${item.answer ?? item.status}`,
				);
				if (item.kind === "decision")
					console.log(
						`  Owner: ${item.owner} · revision ${item.revision}${item.options.length ? ` · Options: ${item.options.join(" / ")}` : ""}${item.reason ? ` · ${item.reason}` : ""}`,
					);
				if (item.evidence !== "Unspecified")
					console.log(`  Evidence: ${item.evidence}`);
				if (item.recommendation)
					console.log(`  Suggested: ${item.recommendation}`);
			}
			for (const guidance of row.practices?.guidance ?? [])
				console.log(`Practice: ${guidance}`);
			for (const note of row.notes) console.log(`${note.kind}: ${note.text}`);
			if (row.files?.length) {
				console.log(
					"Private local attachments. Read the files in place and keep them out of patches, reviews and exports.",
				);
				for (const file of row.files)
					console.log(
						`  [attachment:${file.id}] ${JSON.stringify(file.name)} · ${file.path ? JSON.stringify(file.path) : "unavailable"}`,
					);
			}
			if (row.results.length)
				console.log(
					`Results: ${row.results.map((r) => r.number).join(", ")}. Run kiros review ${row.id}`,
				);
			if (cmd === "add") console.log(`Start with kiros start ${row.id}`);
		}
	} finally {
		core.close();
	}
}
main().catch((error) => {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
});
