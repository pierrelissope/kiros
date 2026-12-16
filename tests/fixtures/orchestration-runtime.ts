import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const [mode, ...args] = process.argv.slice(2);
const directory = process.env.KIROS_TEST_TERMINALS;
const cli = process.env.KIROS_TEST_CLI;
if (!directory || !cli)
	throw Error("The runtime fixture requires an isolated test directory.");
type Terminal = {
	address: string;
	name: string;
	state: "live" | "finished";
	status: { state: string };
	labels: Record<string, string>;
	cwd: string;
	argv: string[];
	pid?: number;
};

const file = (address: string) => join(directory, `${address}.json`);
const save = (terminal: Terminal) =>
	writeFileSync(file(terminal.address), JSON.stringify(terminal));
const hint = (args: string[], flag: string) => args[args.indexOf(flag) + 1];

function spawnTurn(terminal: Terminal, message?: string) {
	const argv = [...terminal.argv];
	if (message) argv[argv.length - 1] += `\n${message}`;
	const child = Bun.spawn(argv, {
		cwd: terminal.cwd,
		env: { ...process.env, HC_TERMINAL_ID: terminal.address },
		stdout: "ignore",
		stderr: "ignore",
	});
	terminal.pid = child.pid;
	save(terminal);
	child.unref();
}

function herdr() {
	const [command] = args;
	if (command === "run") {
		const token = hint(args, "--label").split("=")[1];
		const terminal: Terminal = {
			address: `t${token.replaceAll("-", "")}`,
			name: hint(args, "--name"),
			state: "live",
			status: { state: "done" },
			cwd: hint(args, "--cwd"),
			argv: args.slice(args.indexOf("--") + 1),
			labels: { "kiros-owner": token },
		};
		spawnTurn(terminal);
		return terminal;
	}
	const address = command === "send" ? hint(args, "--json") : args.at(-1);
	const terminal = readdirSync(directory as string)
		.filter((name) => name.endsWith(".json"))
		.map(
			(name) =>
				JSON.parse(
					readFileSync(join(directory as string, name), "utf8"),
				) as Terminal,
		)
		.find((row) => row.address === address || row.name === address);
	if (!terminal) {
		console.error(JSON.stringify({ error: { kind: "not_found" } }));
		process.exit(1);
	}
	if (command === "send") {
		spawnTurn(terminal, args.at(-1));
		return { turn: 1 };
	}
	if (command === "kill") {
		if (terminal.pid) {
			try {
				process.kill(terminal.pid, "SIGTERM");
			} catch {}
		}
		terminal.state = "finished";
		save(terminal);
	}
	return terminal;
}

async function api(method: string, params = {}) {
	const child = Bun.spawn([process.execPath, cli as string, "api"], {
		stdin: new Blob([JSON.stringify({ method, params })]),
		stdout: "pipe",
		stderr: "pipe",
		env: { ...process.env },
	});
	const [status, output, error] = await Promise.all([
		child.exited,
		new Response(child.stdout).text(),
		new Response(child.stderr).text(),
	]);
	if (status) throw Error(`${method}: ${error}`);
	return JSON.parse(output);
}

function verifySpec(
	record: { files?: { id: string; path?: string }[] },
	marker?: string,
) {
	const spec = record.files?.find(({ id }) => !marker || marker.includes(id));
	if (
		!spec?.path ||
		readFileSync(spec.path, "utf8") !==
			"# Private fixture specification\nPreserve the current behavior.\n"
	)
		throw Error("Fixture provider could not read the original spec bytes.");
}

async function triage(id: string, session: string) {
	const request = await api("request.get", { id });
	if (
		request.text.includes("initiative") ||
		request.text.startsWith("Is the existing filter")
	)
		verifySpec(request, request.text);
	if (request.text.includes("prototype") && !request.route) {
		await api("request.completeTriage", {
			id,
			revision: request.revision,
			route: {
				kind: "prototype",
				question: "Can the existing control be demonstrated?",
				rationale: "Run the existing control's local check.",
				evidence: ["Located existing.txt in the checkout."],
			},
		});
		while (!existsSync(join(directory as string, "allow-prototype")))
			await Bun.sleep(200);
		return triage(id, session);
	}
	if (request.text.includes("decision") && !request.route) {
		await api("request.completeTriage", {
			id,
			revision: request.revision,
			route: {
				kind: "decision",
				question: "Who should see reports?",
				options: ["Owners", "Team"],
				rationale: "Visibility needs a product choice.",
				evidence: ["The request leaves visibility open."],
			},
		});
		return;
	}
	if (request.text.includes("decision") && request.route?.kind === "decision") {
		const objective = await api("objective.get", { id: session });
		verifySpec(objective);
	}
	if (request.text.startsWith("Simple owner fixture")) {
		await api("request.completeTriage", {
			id,
			revision: request.revision,
			route: {
				kind: "objective",
				acceptance: "The fixture can deliver this request with one owner.",
				rationale: "No dependencies were found.",
				evidence: ["Read existing.txt."],
				requirements: ["Preserve the label"],
			},
		});
		return;
	}
	if (request.text.includes("initiative")) {
		try {
			await api("initiative.begin", {
				id,
				revision: 1,
				evidence: "The intake worker cannot approve its graph.",
			});
			throw Error("A workflow terminal was allowed to grant approval.");
		} catch (error) {
			if (!String(error).includes("requires the operator")) throw error;
		}
		const marker = readFileSync("existing.txt", "utf8").trim();
		await api("request.completeTriage", {
			id,
			revision: request.revision,
			route: {
				kind: "initiative",
				requirements: [
					"Keep the fixture specification available to all members.",
				],
				decisions: ["Use the current accepted behavior."],
				proposal: "Design and API independently before the dashboard.",
				rationale: "Design acceptance and API readiness are distinct gates.",
				evidence: [`Read existing.txt: ${marker}`],
			},
			graph: {
				title: "Fixture dashboard initiative",
				coordinator: "Release coordinator",
				target: "main",
				members: [
					{
						key: "design",
						intent: "Fixture design",
						acceptance: "Design shows green.",
						check: "grep -qx green design.txt",
					},
					{
						key: "api",
						intent: "Fixture API",
						acceptance: "API reports ready.",
						check: "grep -qx ready api.txt",
					},
					{
						key: "dashboard",
						intent: "Fixture dashboard",
						acceptance: "Dashboard reports ready.",
						check: "grep -qx ready dashboard.txt",
						waitsFor: [
							{ id: "design", when: "done" },
							{ id: "api", when: "ready" },
						],
					},
				],
				scenarios: [
					{
						criterion: "Combined dashboard is ready.",
						expected: "All three files reflect the approved state.",
						command:
							"grep -qx green design.txt && grep -qx ready api.txt && grep -qx ready dashboard.txt && echo combined-ready",
					},
				],
			},
		});
		return;
	}
	const marker = readFileSync("existing.txt", "utf8").trim();
	await api("request.completeTriage", {
		id,
		revision: request.revision,
		route: {
			kind: "available",
			demonstration: `Open existing.txt and read ${marker}.`,
			rationale: "The existing behavior was confirmed in the checkout.",
			evidence: [`Read existing.txt: ${marker}`],
		},
	});
}

async function coordinate(id: string) {
	let waiter: ReturnType<typeof Bun.spawn> | undefined;
	process.on("SIGTERM", () => {
		waiter?.kill();
		process.exit(0);
	});
	for (;;) {
		const initiative = await api("initiative.get", { id });
		verifySpec(initiative);
		const current = initiative.revisions.find(
			(revision: { approval: string | null }) => revision.approval,
		);
		const next = await api("initiative.advance", {
			id,
			revision: current.revision,
		});
		if (next.qa?.closed) return;
		waiter = Bun.spawn(
			[
				process.execPath,
				cli as string,
				"initiative-wait",
				id,
				String(next.cursor),
			],
			{ stdout: "ignore", stderr: "ignore" },
		);
		if (await waiter.exited) throw Error("Coordinator event wait failed.");
	}
}

function git(...args: string[]) {
	const run = Bun.spawnSync(["git", ...args]);
	if (run.exitCode !== 0) throw Error(run.stderr.toString());
}

async function deliver(id: string) {
	const objective = await api("objective.get", { id });
	if (id.startsWith("initiative-")) {
		verifySpec(objective);
		if (
			!objective.intent.includes(
				"Prior decision: Use the current accepted behavior.",
			)
		)
			throw Error("Initiative lost extracted prior decisions.");
	}
	const key = objective.intent.includes("Fixture design")
		? "design"
		: objective.intent.includes("Fixture API")
			? "api"
			: "dashboard";
	const corrected = !!objective.followUp;
	if (corrected) {
		await api("objective.plan", {
			id,
			playbook: "bug-fix",
			followUpOf: objective.followUp.review,
			steps: [{ id: "correct", title: "Correct the finding" }],
		});
		await api("step.start", { id, step: "correct" });
	}
	const value = key === "design" ? (corrected ? "green" : "red") : "ready";
	writeFileSync(`${key}.txt`, `${value}\n`);
	git("add", `${key}.txt`);
	git("commit", "-m", `Write ${key}: ${value}`);
	if (corrected)
		await api("step.done", {
			id,
			step: "correct",
			evidence: "Read the corrected design file.",
		});
	await api("objective.finish", {
		id,
		deliverables: ["report"],
		body: `Candidate ${key} is ${value}.`,
	});
}

async function review(id: string, result: number) {
	const checkout = await api("review.checkout", { id, result });
	verifySpec(checkout);
	const key = checkout.intent.includes("Fixture design")
		? "design"
		: checkout.intent.includes("Fixture API")
			? "api"
			: "dashboard";
	const file = `${key}.txt`;
	const observed = readFileSync(join(checkout.workspace, file), "utf8").trim();
	const changes = observed === "red";
	await api("review.submit", {
		id,
		result,
		digest: checkout.digest,
		verdict: changes ? "changes" : "pass",
		evidence: `Independently read ${file}: ${observed}.`,
		findings: changes
			? [
					{
						severity: "blocking",
						text: "Design must be green.",
						evidence: "Observed red in the reviewed commit.",
					},
				]
			: [],
	});
}

if (mode === "hc") console.log(JSON.stringify(herdr()));
else {
	try {
		const prompt = args.at(-1) ?? "";
		const subject = prompt.match(
			/Subject id: ("[^"]+")\. Subject revision: (\d+)/,
		);
		if (subject) {
			const [, encoded, revision] = subject;
			const id = JSON.parse(encoded);
			if (prompt.includes("kiros playbook kiros-triage")) {
				const session = prompt.match(
					/You own Kiros triage session ([\w-]+)\./,
				)?.[1];
				if (!session) throw Error("Missing triage session.");
				await triage(id, session);
			} else if (prompt.includes("kiros playbook kiros-coordinator"))
				await coordinate(id);
			else if (prompt.includes("kiros playbook kiros-review"))
				await review(id, Number(revision));
			else throw Error("Missing role kickoff.");
		} else {
			const objective = prompt.match(/You own Kiros objective ([\w-]+)\./);
			if (!objective) throw Error("Missing objective kickoff.");
			await deliver(objective[1]);
		}
	} catch (error) {
		writeFileSync(
			join(
				directory,
				`${basename(process.env.HC_TERMINAL_ID ?? "unknown")}.error`,
			),
			String(error),
		);
		process.exitCode = 1;
	}
}
