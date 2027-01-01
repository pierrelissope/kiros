import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Kiros } from "../src/core";
import type { PrivatePractice } from "../src/private-practices";
import { git } from "../src/project";
import { plainLanguage } from "../src/writing";

function fixture() {
	const temp = mkdtempSync(join(tmpdir(), "kiros-flow-"));
	const prev = process.env.KIROS_HOME;
	process.env.KIROS_HOME = join(temp, "catalog");
	const clients: Kiros[] = [];
	function connect(root: string) {
		const core = new Kiros(root);
		clients.push(core);
		return (method: string, params = {}) => core.call({ method, params });
	}
	function repo(name: string) {
		const root = join(temp, name);
		mkdirSync(root);
		git(root, "init", "-q", "-b", "main");
		git(root, "config", "user.email", "kiros@local");
		git(root, "config", "user.name", "Test");
		git(root, "commit", "--allow-empty", "-qm", "init");
		const api = connect(root);
		api("project.configure", {
			practices: {
				delivery: "pr",
				instructions: "Respect project rules.",
				checks: [],
				autoDecide: ["format", "security"],
			},
		});
		git(root, "add", ".kiros");
		git(root, "commit", "-qm", "config");
		return { root, api };
	}
	return {
		temp,
		repo,
		connect,
		close: () => {
			for (const core of clients) core.close();
			if (prev === undefined) delete process.env.KIROS_HOME;
			else process.env.KIROS_HOME = prev;
			rmSync(temp, { recursive: true, force: true });
		},
	};
}

test("dependencies admit the verified revision, survive retries and freeze the starting proof", () => {
	const f = fixture();
	try {
		const { root, api } = f.repo("repo");
		const parent = { id: "api" };
		api("objective.add", {
			...parent,
			intent: "Prepare contract",
			deliverables: ["artifact"],
		});
		const child = {
			id: "client",
			intent: "Use contract",
			waitsFor: [
				{ id: "api", when: "integrated" },
				"api",
				{ id: "api", when: "signal:contract" },
			],
		};
		api("objective.add", child);
		expect(() => api("objective.start", { id: "client" })).toThrow("blocked");
		expect(() =>
			api("objective.dependencies", { id: "api", waitsFor: ["client"] }),
		).toThrow("cycle");
		expect(() =>
			api("objective.dependencies", { id: "client", waitsFor: ["missing"] }),
		).toThrow("Unknown prerequisite");
		expect(api("objective.add", child)).toMatchObject({
			gate: {
				open: false,
				waitsFor: [
					{ id: "api", when: "integrated" },
					{ id: "api", when: "ready" },
					{ id: "api", when: "signal:contract" },
				],
			},
		});
		const { workspace } = api("objective.start", parent) as {
			workspace: string;
		};
		git(workspace, "commit", "--allow-empty", "-qm", "contract");
		api("objective.finish", {
			...parent,
			body: "Contract",
			delivery: "artifact",
			checks: ["test -d .kiros"],
		});
		const signal = {
			...parent,
			name: "contract",
			evidence: "Schema validated",
		};
		api("objective.signal", signal);
		api("objective.signal", signal);
		expect(() =>
			api("objective.signal", { ...signal, evidence: "another" }),
		).toThrow("different");
		expect(api("objective.gate", { id: "client" })).toMatchObject({
			open: false,
			reasons: [expect.stringContaining("starting history")],
		});
		git(root, "merge", "--ff-only", git(workspace, "rev-parse", "HEAD").trim());
		expect(api("objective.start", { id: "client" })).toMatchObject({
			gate: {
				open: true,
				proofs: expect.arrayContaining([
					{ id: "api", when: "signal:contract", proof: "Schema validated" },
				]),
			},
		});
		git(workspace, "commit", "--allow-empty", "-qm", "changed");
		expect(api("objective.gate", { id: "client" })).toMatchObject({
			open: true,
		});
		expect(
			api("objective.add", { id: "later", intent: "Later", waitsFor: ["api"] }),
		).toMatchObject({ gate: { open: false } });
		expect(() =>
			api("objective.dependencies", { id: "client", waitsFor: [] }),
		).toThrow("after start");
		expect(() =>
			api("objective.finish", { ...parent, body: "Change", delivery: "pr" }),
		).toThrow("Missing requested deliverables");
	} finally {
		f.close();
	}
});

test("accepting the latest verified review closes work and preserves ready and integrated prerequisites", () => {
	const f = fixture();
	try {
		const { api, root } = f.repo("accept");
		const id = "contract";
		api("objective.add", { id, intent: "Document the contract" });
		const { workspace } = api("objective.start", { id }) as {
			workspace: string;
		};
		const failed = api("objective.finish", {
			id,
			body: "First review",
			checks: ["false"],
		}) as { number: number };
		expect(() =>
			api("objective.complete", { id, review: failed.number }),
		).toThrow();
		git(workspace, "commit", "--allow-empty", "-qm", "Contract v1");
		const first = api("objective.finish", { id, body: "Verified v1" }) as {
			number: number;
		};
		git(workspace, "commit", "--allow-empty", "-qm", "Contract v2");
		expect(() =>
			api("objective.complete", { id, review: first.number }),
		).toThrow();
		const latest = api("objective.finish", { id, body: "Verified v2" }) as {
			number: number;
		};
		for (const params of [
			{ id },
			{ review: latest.number },
			{ id, review: first.number },
		]) {
			expect(() => api("objective.complete", params)).toThrow();
		}
		expect(api("objective.get", { id })).toMatchObject({ status: "ready" });
		api("objective.add", {
			id: "after-approval",
			intent: "Wait",
			waitsFor: [{ id, when: "done" }],
		});
		expect(api("objective.gate", { id: "after-approval" })).toMatchObject({
			open: false,
		});
		const accept = { id, review: latest.number };
		const cli = Bun.$.escape(resolve(import.meta.dir, "../src/cli.ts"));
		expect(() =>
			api("objective.finish", {
				id,
				body: "Review still being verified when the operator accepts",
				checks: [`bun ${cli} complete contract ${latest.number}`],
			}),
		).toThrow("follow-up");
		expect(api("objective.get", { id })).toMatchObject({ phase: "done" });
		expect(api("objective.complete", accept)).toMatchObject({
			status: "done",
			phase: "done",
		});
		expect(api("objective.gate", { id: "after-approval" })).toMatchObject({
			open: true,
		});
		const reopenedClient = f.connect(root);
		const accepted = reopenedClient("objective.get", { id });
		expect(reopenedClient("objective.complete", accept)).toEqual(accepted);
		expect(api("objective.list")).toContainEqual(
			expect.objectContaining({ id, phase: "done" }),
		);
		expect(() =>
			api("objective.plan", {
				id,
				playbook: "feature",
				steps: [{ id: "extra", title: "Work" }],
			}),
		).toThrow();
		expect(() =>
			api("objective.finish", { id, body: "Another review" }),
		).toThrow();
		expect(api("result.get", { id })).toMatchObject({
			number: latest.number,
			review: "Verified v2",
		});
		expect(
			api("objective.add", {
				id: "consumer",
				intent: "Read the contract",
				waitsFor: [id],
			}),
		).toMatchObject({ gate: { open: true } });
		expect(
			api("objective.add", {
				id: "release",
				intent: "Release the contract",
				waitsFor: [{ id, when: "integrated" }],
			}),
		).toMatchObject({ gate: { open: false } });
		git(root, "merge", "--ff-only", git(workspace, "rev-parse", "HEAD").trim());
		expect(api("objective.gate", { id: "release" })).toMatchObject({
			open: true,
		});
	} finally {
		f.close();
	}
}, 15000);

test("inbox spans repositories, answers and context reach workers, private and shared adoption stay separate", () => {
	const f = fixture();
	try {
		const { root, api } = f.repo("one");
		const other = f.repo("two");
		const id = "fix",
			p = { id };
		api("objective.add", { id, intent: "Repair", delivery: "pr" });
		const { workspace } = api("objective.start", p) as { workspace: string };
		const worker = f.connect(workspace);
		worker("worker.attach", {
			id,
			name: "review",
			provider: "herdr",
			address: "ta",
		});
		worker("objective.context", { id, text: "Keep API compatibility" });
		expect(api("objective.get", p)).toMatchObject({
			workers: [{ address: "ta" }],
			notes: [{ text: "Keep API compatibility" }],
		});
		const routine = {
			id,
			category: "format",
			priority: "routine",
			recommendation: "spaces",
			text: "Indentation?",
			evidence: "Inspected source and formatter",
		};
		expect(() => api("decision.ask", { ...routine, evidence: "" })).toThrow(
			"evidence",
		);
		expect(api("decision.ask", routine)).toMatchObject({
			answer: "spaces",
			resolution: "policy",
		});
		other.api("objective.add", { id, intent: "Other" });
		other.api("objective.note", { id, text: "Status" });
		const ask = { ...routine, category: "security", key: "permissions" };
		const { ref } = worker("decision.ask", ask) as { ref: string };
		expect(api("decision.ask", ask)).toMatchObject({
			ref,
			priority: "critical",
			answer: null,
		});
		expect(other.api("inbox.list", { scope: "all" })).toMatchObject({
			items: [{ ref }, { kind: "notice" }],
		});
		expect(() => api("objective.finish", { id, body: "Report" })).toThrow(
			"blocked",
		);
		expect(() => api("result.publish", p)).toThrow("blocked");
		expect(() => other.api("inbox.resolve", { ref, answer: "yes" })).toThrow(
			"Unknown",
		);
		api("inbox.resolve", { ref, answer: "Use read-only access" });
		worker("inbox.resolve", { ref, answer: "Use read-only access" });
		expect(() => api("inbox.resolve", { ref, answer: "other" })).toThrow(
			"differently",
		);
		expect(worker("objective.get", p)).toMatchObject({
			gate: { open: true },
			inbox: expect.arrayContaining([
				expect.objectContaining({ ref, answer: "Use read-only access" }),
			]),
		});
		for (const answer of ["private", "project", "decline"]) {
			const proposal = worker("improvement.propose", {
				id,
				text: `${answer} rule`,
			}) as { ref: string };
			worker("inbox.resolve", { ref: proposal.ref, answer });
		}
		expect(git(root, "diff", "--", ".kiros/factory.json")).toContain(
			"project rule",
		);
		expect(
			readFileSync(join(root, ".kiros", "factory.json"), "utf8"),
		).not.toContain("private rule");
		expect(git(workspace, "status", "--porcelain")).toBe("");
		api("objective.add", { id: "next", intent: "Follow up" });
		expect(api("objective.start", { id: "next" })).toMatchObject({
			practices: { guidance: ["project rule", "private rule"] },
		});
		expect(api("project.inspect")).toMatchObject({
			privateGuidance: ["private rule"],
		});
		rmSync(other.root, { recursive: true, force: true });
		expect(api("inbox.list", { scope: "all" })).toMatchObject({
			unavailable: [expect.stringContaining("/two")],
		});
	} finally {
		f.close();
	}
});

test("private practices migrate in historical order and replaying old answers leaves them deleted", () => {
	const f = fixture();
	try {
		const { root, api: legacy } = f.repo("private-migration");
		const id = "practices";
		legacy("objective.add", { id, intent: "Adopt practices" });
		const [first] = [
			"Keep diffs small",
			"Check releases",
			"Keep diffs small",
		].map((text) => {
			const proposal = legacy("improvement.propose", { id, text }) as {
				ref: string;
			};
			const answer = { ref: proposal.ref, answer: "private" };
			legacy("inbox.resolve", answer);
			return answer;
		});
		const db = new Database(join(root, ".git", "kiros-core", "core.sqlite3"));
		try {
			db.exec("DROP TABLE private_practices");
		} finally {
			db.close();
		}

		const api = f.connect(root);
		const practices = api("project.privatePractice.list") as PrivatePractice[];
		expect(practices.map(({ text }) => text)).toEqual([
			"Keep diffs small",
			"Check releases",
		]);
		const { id: practiceId, revision } = practices[0];
		expect(
			api("project.privatePractice.delete", { id: practiceId, revision }),
		).toEqual({ deleted: true });
		const reopened = f.connect(root);
		expect(reopened("inbox.resolve", first)).toMatchObject({
			text: "Keep diffs small",
			answer: "private",
		});
		expect(reopened("project.privatePractice.list")).toEqual([practices[1]]);
	} finally {
		f.close();
	}
});

test("private practice changes update future objective guidance and reject stale edits", () => {
	const f = fixture();
	try {
		const { root, api } = f.repo("private-practices");
		const other = f.connect(root);
		const first = api("project.privatePractice.add", {
			text: "  Use staged fixtures  ",
		}) as PrivatePractice;
		expect(first).toMatchObject({ text: "Use staged fixtures", revision: 1 });
		expect(other("project.privatePractice.add", { text: first.text })).toEqual(
			first,
		);
		expect(() => api("project.privatePractice.add", { text: "  \n " })).toThrow(
			"Missing",
		);
		const previous = { id: "previous" };
		api("objective.add", { ...previous, intent: "Started before the edit" });
		expect(api("objective.start", previous)).toMatchObject({
			practices: { guidance: [first.text] },
		});

		const second = api("project.privatePractice.add", {
			text: "Check fixture results",
		});
		expect(() =>
			api("project.privatePractice.update", {
				...first,
				text: "Check fixture results",
			}),
		).toThrow("already exists");
		const updated = other("project.privatePractice.update", {
			...first,
			text: "Use local fixtures",
		}) as typeof first;
		expect(updated).toEqual({
			...first,
			text: "Use local fixtures",
			revision: 2,
		});
		expect(() => api("project.privatePractice.update", first)).toThrow(
			"changed",
		);
		const { id, revision } = first;
		expect(() => api("project.privatePractice.delete", { id })).toThrow(
			"Invalid private practice revision",
		);
		expect(() =>
			api("project.privatePractice.delete", { id, revision }),
		).toThrow("changed");
		expect(api("project.inspect")).toMatchObject({
			privateGuidance: [updated.text, "Check fixture results"],
		});
		const removal = { id, revision: updated.revision };
		api("project.privatePractice.delete", removal);
		expect(api("project.privatePractice.list")).toEqual([second]);
		expect(() => api("project.privatePractice.delete", removal)).toThrow(
			"Unknown",
		);
		expect(api("objective.get", previous)).toMatchObject({
			practices: { guidance: [first.text] },
		});
		const next = { id: "next" };
		api("objective.add", { ...next, intent: "Started after the deletion" });
		expect(api("objective.start", next)).toMatchObject({
			practices: { guidance: ["Check fixture results"] },
		});
		expect(
			f.repo("different-clone").api("project.privatePractice.list"),
		).toEqual([]);
	} finally {
		f.close();
	}
});

test("two API clients racing to add opposite dependencies cannot deadlock the queue", async () => {
	const f = fixture();
	try {
		const { root, api } = f.repo("repo");
		for (const id of ["a", "b"]) api("objective.add", { id, intent: id });
		const processes = [
			["a", "b"],
			["b", "a"],
		].map(([id, parent]) =>
			Bun.spawn(
				[process.execPath, resolve(import.meta.dir, "../src/cli.ts"), "api"],
				{
					cwd: root,
					stdin: new Blob([
						JSON.stringify({
							method: "objective.dependencies",
							params: { id, waitsFor: [parent] },
						}),
					]),
					stdout: "ignore",
					stderr: "pipe",
				},
			),
		);
		expect((await Promise.all(processes.map((x) => x.exited))).sort()).toEqual([
			0, 1,
		]);
		expect(
			(
				await Promise.all(processes.map((x) => new Response(x.stderr).text()))
			).join(""),
		).toContain("cycle");
	} finally {
		f.close();
	}
});

function fakeOwners(temp: string, root: string) {
	for (const runtime of ["codex", "claude"])
		writeFileSync(join(temp, runtime), "#!/bin/sh\nexit 0", {
			mode: 0o755,
		});
	const registry = join(temp, "terminals.json");
	writeFileSync(
		join(temp, "hc"),
		`#!${process.execPath}
import {readFileSync,writeFileSync,existsSync} from "node:fs";
const store=${JSON.stringify(registry)},rows=existsSync(store)?JSON.parse(readFileSync(store)):[];
const [cmd,...args]=process.argv.slice(2);
const value=flag=>args[args.indexOf(flag)+1];
let item=rows.find(x=>x.address===args.at(-1)||x.name===args.at(-1));
if(cmd==="ls"){console.log(JSON.stringify({terminals:rows}));process.exit(0);}
if(cmd==="get" && !item) { console.error(JSON.stringify({error:{kind:"not_found"}}));process.exit(1); }
if(cmd==="kill")item.state="finished";
if(cmd==="send"){
  if(args.includes("--force")) process.exit(1);
  item=rows.find(x=>x.address===value("--json"));
  (item.messages??=[]).push(args.at(-1));
  writeFileSync(store,JSON.stringify(rows)); if(item.loseReceipt)process.exit(1); console.log(JSON.stringify({turn:item.messages.length}));process.exit(0);
}
if(cmd==="run"){item={address:"t"+(rows.length+1),state:"live",labels:{"kiros-owner":value("--label").split("=")[1]},name:value("--name"),cwd:value("--cwd"),argv:args.slice(args.indexOf("--")+1)};rows.push(item);}
writeFileSync(store,JSON.stringify(rows));if(cmd==="run" && rows.length===1) process.exit(1);
console.log(JSON.stringify(item));
`,
		{ mode: 0o755 },
	);
	const api = (method: string, params = {}) => {
		const proc = Bun.spawnSync(
			[process.execPath, resolve(import.meta.dir, "../src/cli.ts"), "api"],
			{
				cwd: root,
				env: { ...process.env, PATH: `${temp}:${process.env.PATH}` },
				stdin: Buffer.from(JSON.stringify({ method, params })),
			},
		);
		if (proc.exitCode) throw Error(proc.stderr.toString());
		return JSON.parse(proc.stdout.toString());
	};
	return { api, registry };
}

test("Codex launches use the objective override before the shared user preference", () => {
	const f = fixture();
	try {
		const { root } = f.repo("project");
		const other = f.repo("other");
		const { api, registry } = fakeOwners(f.temp, root);
		const cli = (...args: string[]) =>
			Bun.spawnSync(
				[
					process.execPath,
					resolve(import.meta.dir, "../src/cli.ts"),
					"codex-model",
					...args,
				],
				{
					cwd: root,
					env: { ...process.env, KIROS_HOME: join(f.temp, "catalog") },
				},
			);
		const id = "export";
		api("objective.add", { id, intent: "Export data" });
		expect(cli("set", "gpt-6.3-astra").exitCode).toBe(0);
		expect(other.api("codexModel.get")).toEqual({
			model: "gpt-6.3-astra",
			source: "user",
		});
		for (const model of ["", "--help", "two words", 42, undefined])
			expect(() => api("codexModel.set", { model })).toThrow();
		expect(cli("set", "custom", id).exitCode).toBe(0);
		expect(JSON.parse(cli("show", id).stdout.toString())).toEqual({
			model: "custom",
			source: "objective",
		});
		// The fake terminal loses its first launch receipt.
		expect(() => api("objective.run", { id, runtime: "codex" })).toThrow();
		expect(api("codexModel.set", { id, model: null })).toEqual({
			model: "gpt-6.3-astra",
			source: "user",
		});
		api("objective.run", { id });
		api("objective.add", { id: "check", intent: "Check data" });
		api("objective.run", { id: "check", runtime: "codex" });
		const rows = JSON.parse(readFileSync(registry, "utf8"));
		expect(
			rows.map(
				({ argv }: { argv: string[] }) => argv[argv.indexOf("--model") + 1],
			),
		).toEqual(["custom", "gpt-6.3-astra"]);
		expect(JSON.parse(cli("reset").stdout.toString())).toEqual({
			model: "gpt-6.2-sol",
			source: "default",
		});
	} finally {
		f.close();
	}
});

test("owner launch and handoff requests survive retries and uncertain responses", () => {
	const f = fixture();
	try {
		const { root } = f.repo("project");
		const { api, registry } = fakeOwners(f.temp, root);
		const id = "export";
		api("objective.add", { id, intent: "Report on CSV exports" });
		expect(() => api("objective.run", { id, runtime: "claude" })).toThrow();
		const a = api("objective.run", { id }) as {
			token: string;
			address: string;
		};
		expect(a.address).toBe("t1");
		const guard = (input: object) =>
			Bun.spawnSync(
				[
					process.execPath,
					resolve(import.meta.dir, "../src/cli.ts"),
					"stop-guard",
					id,
				],
				{ cwd: root, stdin: Buffer.from(JSON.stringify(input)) },
			).stdout.toString();
		expect(JSON.parse(guard({}))).toMatchObject({ decision: "block" });
		expect(guard({ stop_hook_active: true })).toBe("");
		expect(() =>
			api("objective.finish", {
				id,
				body: "Bad template",
				html: "<h1>Review</h1>",
			}),
		).toThrow("review-template.html");
		const handoff = {
			id,
			runtime: "codex",
			from: a.token,
			checkpoint: "Continue the CSV test.",
		};
		const b = api("objective.handoff", handoff);
		expect(api("objective.handoff", handoff)).toEqual(b);
		expect(() =>
			api("objective.handoff", { ...handoff, checkpoint: "Stale request" }),
		).toThrow("changed");
		const rows = JSON.parse(readFileSync(registry, "utf8"));
		expect(rows).toHaveLength(2);
		expect(rows[0].argv.at(-1)).toStartWith("/poteto-mode ");
		expect(rows[0].argv.at(-1)).toContain("kiros skill poteto-mode");
		expect(rows[1].argv.at(-1)).toStartWith("$poteto-mode ");
		for (const row of rows) expect(row.argv.at(-1)).toContain(plainLanguage);
		expect(rows[0]).toMatchObject({
			state: "finished",
			argv: [
				join(f.temp, "claude"),
				"--dangerously-skip-permissions",
				"--session-id",
				expect.any(String),
				"--settings",
				expect.stringContaining(`stop-guard ${id}`),
				expect.stringContaining("kiros show export"),
			],
		});
		expect(rows[1]).toMatchObject({
			state: "live",
			cwd: rows[0].cwd,
			argv: [
				join(f.temp, "codex"),
				"--no-daemon",
				"--yolo",
				"--model",
				"gpt-6.2-sol",
				expect.stringContaining("kiros show export"),
			],
		});
		expect(api("objective.get", { id })).toMatchObject({
			owner: { address: "t2", checkpoint: handoff.checkpoint },
		});
		const question = api("decision.ask", {
			id,
			category: "authorization",
			text: "May I continue?",
			key: "permission",
			options: ["Yes", "No"],
		});
		const refuse = {
			ref: question.ref,
			answer: "No",
			custom: true,
		};
		expect(api("inbox.resolve", refuse)).toMatchObject({
			status: "rejected",
			answer: null,
			reason: "No",
			notification: { state: "sent" },
		});
		expect(api("objective.gate", { id }).open).toBe(false);
		api("inbox.resolve", refuse);
		api("decision.renew", { ref: question.ref, revision: 0 });
		const reply = {
			ref: question.ref,
			answer: "Use the fixture",
			revision: 1,
			custom: true,
		};
		const offline = JSON.parse(readFileSync(registry, "utf8"));
		offline[1].status = { state: "blocked" };
		writeFileSync(registry, JSON.stringify(offline));
		expect(api("inbox.resolve", reply)).toMatchObject({
			answer: reply.answer,
			notification: { state: "unavailable" },
		});
		expect(api("objective.gate", { id }).open).toBe(true);
		offline[1].status = { state: "done" };
		writeFileSync(registry, JSON.stringify(offline));
		expect(api("inbox.resolve", reply)).toMatchObject({
			notification: { state: "sent" },
		});
		api("inbox.resolve", reply);
		const delivered = JSON.parse(readFileSync(registry, "utf8"));
		expect(delivered[0].messages).toBeUndefined();
		expect(delivered[1].messages).toHaveLength(2);
		expect(delivered[1].messages[1]).toContain(question.ref);
		expect(delivered[1].messages[1]).not.toContain(reply.answer);

		api("objective.plan", { id, playbook: "Investigation" });
		api("objective.handoff", { ...handoff, from: b.token, runtime: "claude" });
		const resumed = JSON.parse(readFileSync(registry, "utf8"))[2].argv.at(-1);
		expect(resumed).toContain("Resume the recorded playbook");
		expect(resumed).not.toContain("/poteto-mode");
		const next = api("decision.ask", {
			id,
			key: "next",
			category: "product",
			text: "Which output?",
			evidence: "Checked the fixture",
		});
		const terminals = JSON.parse(readFileSync(registry, "utf8"));
		terminals[2].loseReceipt = true;
		writeFileSync(registry, JSON.stringify(terminals));
		const answer = { ref: next.ref, answer: "Report" };
		expect(api("inbox.resolve", answer)).toMatchObject({
			answer: "Report",
			notification: { state: "unconfirmed" },
		});
		expect(api("inbox.resolve", answer)).toMatchObject({
			notification: { state: "unconfirmed" },
		});
		expect(JSON.parse(readFileSync(registry, "utf8"))[2].messages).toHaveLength(
			1,
		);
	} finally {
		f.close();
	}
});

test("framing names the objective without changing its request or losing its title on revision", () => {
	const f = fixture();
	try {
		const { api } = f.repo("titles");
		const id = "exports";
		const intent =
			"Fix CSV exports.\r\nKeep the header when the result is empty.";
		const steps = [{ id: "fix", title: "Keep the CSV header" }];
		const title = "Preserve empty CSV headers";
		api("objective.add", { id, intent });
		expect(api("objective.list")).toMatchObject([
			{ id, title: "Fix CSV exports.", intent },
		]);
		const { workspace } = api("objective.start", { id }) as {
			workspace: string;
		};
		const worker = f.connect(workspace);
		worker("objective.plan", { id, playbook: "feature" });
		expect(() => worker("objective.plan", { id, revision: 1, title })).toThrow(
			"first steps",
		);
		expect(() =>
			worker("objective.plan", { id, revision: 1, steps, title: "two\nlines" }),
		).toThrow("one line");
		const framed = { id, revision: 1, steps, title };
		worker("objective.plan", framed);
		expect(worker("objective.plan", framed)).toMatchObject({
			title,
			intent,
			plan: { revision: 2 },
		});
		expect(() =>
			api("objective.plan", { id, title: "Other", revision: 1 }),
		).toThrow("revision");
		api("objective.plan", {
			id,
			revision: 2,
			steps: [...steps, { id: "test", title: "Test exports" }],
		});
		worker("step.start", { id, step: "fix" });
		worker("step.done", { id, step: "fix", evidence: "Header present" });
		expect(api("objective.list")).toMatchObject([
			{ id, title, intent, progress: { done: 1, total: 2 } },
		]);
		expect(api("objective.get", { id })).toMatchObject({ title, intent });
	} finally {
		f.close();
	}
});

test("a scoped decision holds dependent steps while another worker finishes; answering resumes the plan", async () => {
	const f = fixture();
	try {
		const { root, api } = f.repo("backend"),
			id = "office";
		api("objective.add", {
			id,
			intent: "Build back-office routes",
			delivery: "report",
		});
		const { workspace } = api("objective.start", { id }) as {
			workspace: string;
		};
		const other = f.connect(workspace);
		expect(api("objective.plan", { id, playbook: "feature" })).toMatchObject({
			phase: "framing",
			plan: { revision: 1, playbook: "feature" },
		});
		const steps = [
			{ id: "routes", title: "Implement protected routes" },
			{ id: "types", title: "Generate API types" },
			{ id: "tests", title: "Test routes", after: ["routes", "types"] },
		];
		const plan = { id, steps, revision: 1 };
		expect(other("objective.plan", plan)).toMatchObject({
			phase: "executing",
			plan: {
				revision: 2,
				steps: [{ state: "ready" }, { state: "ready" }, { state: "waiting" }],
			},
		});
		other("objective.plan", plan);
		expect(() =>
			api("objective.plan", {
				...plan,
				steps: [...steps, { id: "docs", title: "Write docs" }],
			}),
		).toThrow("revision");
		expect(() =>
			api("objective.plan", {
				id,
				revision: 2,
				steps: [{ ...steps[0], after: ["tests"] }, ...steps.slice(1)],
			}),
		).toThrow("cycle");
		api("step.start", { id, step: "routes" });
		other("step.start", { id, step: "types" });
		expect(api("objective.get", { id })).toMatchObject({
			plan: {
				steps: [
					{ state: "running" },
					{ state: "running" },
					{ state: "waiting" },
				],
			},
		});
		const ask = {
			id,
			key: "permission",
			priority: "critical",
			text: "Which roles may export?",
			blocks: ["routes"],
		};
		const { ref } = api("decision.ask", ask) as { ref: string };
		expect(other("decision.ask", ask)).toMatchObject({
			ref,
			blocks: ["routes"],
		});
		expect(() => api("decision.ask", { ...ask, blocks: ["types"] })).toThrow(
			"different item",
		);
		expect(() =>
			api("decision.ask", { ...ask, key: "typo", blocks: ["unknown"] }),
		).toThrow("Unknown");
		expect(api("objective.get", { id })).toMatchObject({
			phase: "executing",
			gate: { open: true },
			plan: {
				steps: [
					{ state: "blocked", decisions: [ref] },
					{ state: "running", decisions: [] },
					{ state: "blocked", decisions: [ref] },
				],
			},
		});
		expect(() =>
			api("step.done", { id, step: "routes", evidence: "Premature" }),
		).toThrow("blocked");
		expect(() => api("objective.finish", { id, body: "Incomplete" })).toThrow(
			"Complete the plan",
		);
		const cli = (...args: string[]) =>
			Bun.spawnSync(
				[process.execPath, resolve(import.meta.dir, "../src/cli.ts"), ...args],
				{ cwd: root },
			);
		expect(cli("show", id).stdout.toString()).toContain("[blocked] routes");
		other("step.done", {
			id,
			step: "types",
			evidence: "Generated schema validates",
		});
		expect(cli("list").stdout.toString()).toContain("waiting · 1/3 steps");
		const waiting = Bun.spawn(
			[
				process.execPath,
				resolve(import.meta.dir, "../src/cli.ts"),
				"wait",
				id,
				"routes",
			],
			{ cwd: root, stdout: "pipe", stderr: "pipe" },
		);
		try {
			await Bun.sleep(200);
			expect(waiting.exitCode).toBeNull();
			other("inbox.resolve", { ref, answer: "Admin only" });
			expect(await waiting.exited).toBe(0);
		} finally {
			waiting.kill();
		}
		expect(other("objective.get", { id })).toMatchObject({
			phase: "executing",
			plan: {
				steps: [{ state: "running" }, { state: "done" }, { state: "waiting" }],
			},
		});
		api("step.done", { id, step: "routes", evidence: "Permissions covered" });
		expect(() =>
			api("objective.plan", { id, revision: 2, steps: steps.slice(1) }),
		).toThrow("Keep started steps");
		const revised = steps.map((s) =>
			s.id === "tests" ? { ...s, title: "Verify admin policy" } : s,
		);
		api("objective.plan", { id, revision: 2, steps: revised });
		const global = api("decision.ask", {
			id,
			text: "Pause all work?",
			priority: "critical",
		}) as { ref: string };
		expect(() => other("step.start", { id, step: "tests" })).toThrow("blocked");
		api("inbox.resolve", { ref: global.ref, answer: "Proceed" });
		expect(cli("step", id, "tests").exitCode).toBe(0);
		expect(cli("done", id, "tests", "Suite passed").exitCode).toBe(0);
		other("objective.finish", { id, body: "Reviewed API" });
		expect(
			other("step.done", { id, step: "tests", evidence: "Suite passed" }),
		).toMatchObject({ phase: "ready", plan: { done: 3 } });
	} finally {
		f.close();
	}
}, 15000);

test("pre-plan decisions remain objective-wide when an existing clone is upgraded", () => {
	const f = fixture();
	try {
		const { root, api } = f.repo("legacy"),
			id = "legacy";
		api("objective.add", { id, intent: "Existing request" });
		api("objective.start", { id });
		const { ref } = api("decision.ask", {
			id,
			text: "Can we proceed?",
			priority: "critical",
		}) as { ref: string };
		const db = new Database(join(root, ".git", "kiros-core", "core.sqlite3"));
		try {
			db.exec(
				"ALTER TABLE inbox DROP COLUMN blocks; ALTER TABLE inbox DROP COLUMN details; DROP TABLE plans; DROP TABLE learning_runs",
			);
		} finally {
			db.close();
		}
		const upgraded = f.connect(root);
		expect(upgraded("objective.get", { id })).toMatchObject({
			plan: null,
			phase: "waiting",
			inbox: [{ ref, blocks: [] }],
		});
		upgraded("inbox.resolve", { ref, answer: "Proceed" });
		expect(
			upgraded("objective.finish", { id, body: "Existing review" }),
		).toMatchObject({ review: "Existing review" });
	} finally {
		f.close();
	}
});

test("resolving one scoped decision preserves other blockers on the same step", () => {
	const f = fixture();
	try {
		const { api } = f.repo("two-questions"),
			id = "backend";
		api("objective.add", { id, intent: "Backend" });
		api("objective.start", { id });
		api("objective.plan", {
			id,
			playbook: "feature",
			steps: [
				{ id: "routes", title: "Routes" },
				{ id: "audit", title: "Audit log" },
			],
		});
		const one = api("decision.ask", {
			id,
			text: "Which role?",
			blocks: ["routes"],
			priority: "critical",
		}) as { ref: string };
		const two = api("decision.ask", {
			id,
			text: "Which permissions?",
			blocks: ["routes", "audit"],
			priority: "critical",
		}) as { ref: string };
		api("inbox.resolve", { ref: two.ref, answer: "Read-only" });
		expect(api("objective.gate", { id, step: "routes" })).toMatchObject({
			open: false,
			step: { decisions: [one.ref] },
		});
		expect(api("objective.gate", { id, step: "audit" })).toMatchObject({
			open: true,
			step: { state: "ready" },
		});
	} finally {
		f.close();
	}
});

test("worker questions replay across clients and stale or rejected decisions never release the step", () => {
	const f = fixture();
	try {
		const { root, api } = f.repo("decisions"),
			id = "backend";
		api("objective.add", { id, intent: "Pick the export format" });
		const started = api("objective.start", { id }) as { workspace: string };
		const worker = f.connect(started.workspace);
		api("objective.plan", {
			id,
			playbook: "feature",
			steps: [{ id: "export", title: "Export" }],
		});
		const ask = {
			id,
			text: "Which export format?",
			category: "product",
			priority: "routine",
			owner: "product lead",
			options: ["CSV", "JSON"],
			recommendation: "CSV",
			evidence: "Both clients supported",
			blocks: ["export"],
		};
		const cli = (...args: string[]) =>
			Bun.spawnSync(
				[process.execPath, resolve(import.meta.dir, "../src/cli.ts"), ...args],
				{
					cwd: root,
					env: { ...process.env, KIROS_HOME: join(f.temp, "catalog") },
				},
			);
		const submitted = cli(
			"ask",
			id,
			"product",
			"routine",
			ask.text,
			ask.evidence,
			"CSV",
			"--owner",
			ask.owner,
			"--option",
			"CSV",
			"--option",
			"JSON",
			"--blocks",
			"export",
		);
		expect(submitted.exitCode).toBe(0);
		const ref = submitted.stdout.toString().split(" ")[0];
		expect(worker("decision.ask", ask)).toMatchObject({
			ref,
			options: ask.options,
			owner: ask.owner,
			answer: null,
		});
		expect(api("inbox.list", { scope: "all" })).toMatchObject({
			items: [{ ref }],
		});
		expect(() => api("inbox.resolve", { ref, answer: "XML" })).toThrow(
			"recorded options",
		);
		const answer = "Use XML for the partner feed.";
		const missing = cli("answer", ref, "--custom");
		expect(missing.exitCode).toBe(1);
		expect(missing.stderr.toString()).toContain("Usage: kiros answer");
		const misuse = cli("start", id, "--codex");
		expect(misuse.exitCode).toBe(1);
		expect(misuse.stderr.toString()).toContain("kiros run ID codex|claude");
		const context = cli("context", id, answer);
		expect(context.exitCode).toBe(0);
		expect(context.stdout.toString()).toContain(
			"Open decisions still need an answer",
		);
		expect(worker("objective.gate", { id, step: "export" })).toMatchObject({
			open: false,
		});
		expect(() => api("inbox.resolve", { ref, answer, custom: "true" })).toThrow(
			"boolean",
		);
		expect(
			api("inbox.resolve", {
				ref,
				outcome: "rejected",
				answer: "Need legal review",
			}),
		).toMatchObject({ answer: null, status: "rejected" });
		expect(worker("objective.gate", { id, step: "export" })).toMatchObject({
			open: false,
		});
		expect(() => api("inbox.resolve", { ref, answer, custom: true })).toThrow(
			"Renew",
		);
		expect(api("decision.renew", { ref, revision: 0 })).toMatchObject({
			revision: 1,
			status: "pending",
		});
		expect(cli("answer", ref, answer, "--custom").stderr.toString()).toContain(
			"revision",
		);
		const receipt = cli("answer", ref, answer, "1", "--custom");
		expect(receipt.exitCode).toBe(0);
		expect(receipt.stdout.toString()).toContain(
			`answered · revision 1 · ${answer}`,
		);
		expect(receipt.stdout.toString()).toContain("No owner session to notify.");
		expect(
			api("inbox.resolve", { ref, answer, revision: 1, custom: true }),
		).toMatchObject({
			resolution: "human",
			notification: { state: "no_owner" },
		});
		expect(() =>
			api("inbox.resolve", {
				ref,
				answer: "Use YAML",
				revision: 1,
				custom: true,
			}),
		).toThrow("differently");
		expect(worker("decision.ask", ask)).toMatchObject({
			ref,
			status: "answered",
			answer,
		});
		expect(worker("objective.gate", { id, step: "export" })).toMatchObject({
			open: true,
		});
		expect(api("inbox.list", {})).toMatchObject({ items: [] });
		const practice = worker("improvement.propose", {
			id,
			text: "Check partner feeds",
		}) as { ref: string };
		expect(() =>
			api("inbox.resolve", {
				ref: practice.ref,
				answer: "project",
				custom: true,
			}),
		).toThrow("Only decisions");
		const expired = worker("decision.ask", {
			...ask,
			key: "timed",
			expiresAt: "2000-01-01T00:00:00Z",
		}) as { ref: string };
		expect(() =>
			api("inbox.resolve", { ref: expired.ref, answer, custom: true }),
		).toThrow("expired");
		expect(cli("show", id).stdout.toString()).toContain("expired");
		expect(() => worker("step.start", { id, step: "export" })).toThrow(
			"blocked",
		);
	} finally {
		f.close();
	}
});

test("cause lookup includes first reports across objectives without changing the inbox", () => {
	const f = fixture();
	try {
		const { api } = f.repo("factory");
		const note = {
			kind: "friction",
			category: "setup",
			text: "The test has no orders",
			notify: false,
			cause: "missing-orders",
			practice: "Seed orders before testing",
		};
		const first = { id: "queued" };
		api("objective.add", { ...first, intent: "Export orders" });
		api("objective.note", { ...first, ...note });
		api("objective.note", { ...first, ...note, practice: "Retry" });
		const queued = {
			cause: note.cause,
			objective: first.id,
			playbook: null,
			practice: note.practice,
		};
		expect(api("improvement.causes")).toEqual([queued]);

		const second = { id: "active" };
		api("objective.add", { ...second, intent: "Import orders" });
		api("objective.start", second);
		api("objective.plan", { ...second, playbook: "feature" });
		api("decision.ask", { ...second, ...note, evidence: "Clean checkout" });
		api("objective.note", {
			...second,
			...note,
			cause: "critical",
			priority: "critical",
		});
		api("objective.note", { ...second, ...note, cause: "empty-db" });
		const active = { ...queued, objective: second.id, playbook: "feature" };
		const inbox = api("inbox.list");
		expect(api("improvement.causes")).toEqual([
			{ ...active, cause: "empty-db" },
			active,
			queued,
		]);
		expect(api("inbox.list")).toEqual(inbox);
		api("objective.delete", first);
		expect(api("improvement.causes")).toEqual([
			{ ...active, cause: "empty-db" },
			active,
		]);
	} finally {
		f.close();
	}
});

test("recurrence counts distinct comparable objectives and only measures runs exposed to the adopted practice", () => {
	const f = fixture();
	try {
		const { root, api } = f.repo("factory");
		function start(id: string, playbook = "feature") {
			api("objective.add", { id, intent: id });
			const row = api("objective.start", { id }) as { workspace: string };
			api("objective.plan", { id, playbook });
			return row.workspace;
		}
		const blocker = {
			category: "setup",
			text: "Which fixture should seed exports?",
			evidence: "Clean setup has no customer",
			cause: "missing-export-fixture",
			practice: "Seed an empty customer fixture before running export tests",
		};
		start("clean-before");
		start("first");
		start("second");
		start("unrelated", "investigation");
		api("decision.ask", { id: "first", ...blocker });
		api("decision.ask", { id: "first", ...blocker, key: "different-attempt" });
		api("decision.ask", { id: "unrelated", ...blocker });
		for (const id of ["first", "second"])
			api("decision.ask", {
				...blocker,
				id,
				category: "approval",
				cause: "mandatory",
				priority: "routine",
				recommendation: "proceed",
			});
		expect(api("improvement.metrics")).toEqual([]);
		const second = {
			id: "second",
			...blocker,
			text: "How should I create the missing fixture?",
		};
		api("decision.ask", second);
		api("decision.ask", second);
		const observed = api("improvement.metrics") as { proposal: string }[];
		expect(observed).toMatchObject([
			{
				cause: blocker.cause,
				before: { eligible: 3, affected: ["first", "second"], rate: 2 / 3 },
				after: { eligible: 0, rate: null },
			},
		]);
		const ref = observed[0].proposal;
		const inbox = api("inbox.list") as {
			items: { ref: string; kind: string; evidence: string }[];
		};
		expect(inbox.items.filter((i) => i.kind === "improvement")).toHaveLength(1);
		expect(inbox.items.find((i) => i.ref === ref)?.evidence).toContain(
			"kiros show first, kiros show second",
		);
		api("inbox.resolve", { ref, answer: "project" });
		api("inbox.resolve", { ref, answer: "project" });
		start("clean-after");
		start("recurs");
		api("objective.note", {
			id: "recurs",
			kind: "friction",
			notify: false,
			...blocker,
		});
		const alternate = join(f.temp, "other-worktree");
		git(root, "worktree", "add", "--detach", alternate, "HEAD");
		const oldConfig = f.connect(alternate);
		oldConfig("objective.add", { id: "unexposed", intent: "Other branch" });
		oldConfig("objective.start", { id: "unexposed" });
		oldConfig("objective.plan", { id: "unexposed", playbook: "feature" });
		expect(api("improvement.metrics")).toMatchObject([
			{
				before: { eligible: 3 },
				after: { eligible: 2, affected: ["recurs"], rate: 0.5 },
				adoption: "project",
			},
		]);
		const out = Bun.spawnSync(
			[
				process.execPath,
				resolve(import.meta.dir, "../src/cli.ts"),
				"improvements",
			],
			{ cwd: root },
		);
		expect(out.stdout.toString()).toContain("After: 1/2 (50%)");
	} finally {
		f.close();
	}
}, 15000);

test("an integrated code fix counts only subsequent baseline commits containing it", () => {
	const f = fixture();
	try {
		const { root, api } = f.repo("codefix");
		const cause = {
			category: "workflow",
			cause: "missing-fixture",
			practice: "Ship the test fixture",
			kind: "friction",
			text: "Missing fixture",
			notify: false,
		};
		for (const id of ["a", "b"]) {
			api("objective.add", { id, intent: id });
			api("objective.start", { id });
			api("objective.note", { id, ...cause });
			api("objective.plan", { id, playbook: "bug-fix" });
		}
		const [{ proposal }] = api("improvement.metrics") as { proposal: string }[];
		const other = join(f.temp, "old");
		git(root, "worktree", "add", "--detach", other, "HEAD");
		writeFileSync(join(root, "fixture"), "example");
		git(root, "add", "fixture");
		git(root, "commit", "-qm", "add fixture");
		const commit = git(root, "rev-parse", "HEAD").trim();
		api("inbox.resolve", { ref: proposal, answer: "implemented", commit });
		for (const [id, checkout] of [
			["with-fix", root],
			["without-fix", other],
		]) {
			const client = f.connect(checkout);
			client("objective.add", { id, intent: id });
			client("objective.start", { id });
			client("objective.plan", { id, playbook: "bug-fix" });
		}
		expect(api("improvement.metrics")).toMatchObject([
			{ fixCommit: commit, after: { eligible: 1, rate: 0 } },
		]);
	} finally {
		f.close();
	}
}, 15000);

test("each review follow-up explicitly reroutes before work, including same-playbook replies", () => {
	const f = fixture();
	try {
		const { root } = f.repo("follow");
		const { api, registry } = fakeOwners(f.temp, root);
		const id = "isolation";
		api("objective.add", { id, intent: "Isolate worktrees" });
		expect(() => api("objective.run", { id, runtime: "claude" })).toThrow();
		api("objective.run", { id });
		const steps = [{ id: "test", title: "Test isolation" }];
		api("objective.plan", { id, playbook: "Feature", steps });
		api("step.start", { id, step: "test" });
		api("step.done", { id, step: "test", evidence: "checked A" });
		const first = api("objective.finish", { id, body: "V1" });
		expect(
			api("objective.complete", { id, review: first.number }),
		).toMatchObject({ phase: "done" });
		expect(() => api("objective.run", { id })).toThrow("follow-up");
		const acceptedOwner = api("objective.get", { id }).owner;
		expect(() =>
			api("objective.handoff", {
				id,
				from: acceptedOwner.token,
				runtime: "codex",
				checkpoint: "Resume",
			}),
		).toThrow("follow-up");
		expect(api("objective.get", { id }).owner).toEqual(acceptedOwner);
		const follow = {
			id,
			review: first.number,
			text: "Show isolation after deleting A",
		};
		const terminals = () => JSON.parse(readFileSync(registry, "utf8"));
		expect(() =>
			api("objective.followUp", { ...follow, review: first.number + 1 }),
		).toThrow("latest");
		expect(api("objective.followUp", follow).dispatch).toBe("sent");
		expect(() =>
			api("objective.complete", { id, review: first.number }),
		).toThrow();
		api("objective.followUp", follow);
		expect(terminals()[0].messages).toHaveLength(1);
		expect(terminals()[0].messages[0]).toStartWith("/poteto-mode ");
		expect(terminals()[0].messages[0]).toContain(follow.text);
		expect(terminals()[0].messages[0]).toContain(plainLanguage);
		expect(terminals()[0].messages[0]).toContain(
			"Plan a PR by default for repository changes to integrate.",
		);
		expect(api("objective.get", { id })).toMatchObject({
			phase: "routing",
			followUp: { previousPlaybook: "Feature", playbook: null },
		});
		expect(() => api("step.start", { id, step: "test" })).toThrow(
			"poteto-mode",
		);
		expect(() => api("objective.finish", { id, body: "Too early" })).toThrow(
			"poteto-mode",
		);
		expect(() => api("objective.plan", { id, playbook: "Feature" })).toThrow(
			"poteto-mode",
		);
		api("objective.plan", {
			id,
			playbook: "Feature",
			followUpOf: first.number,
			revision: 1,
			steps: [...steps, { id: "cleanup", title: "Remove A" }],
		});
		api("step.start", { id, step: "cleanup" });
		api("step.done", { id, step: "cleanup", evidence: "B survived" });
		const second = api("objective.finish", { id, body: "V2" });
		expect(second.followUpOf).toBe(first.number);
		expect(api("result.get", { id, number: first.number }).review).toBe("V1");
		const current = api("objective.get", { id }).owner;
		api("objective.handoff", {
			id,
			from: current.token,
			runtime: "codex",
			checkpoint: "Read V2",
		});
		const rows = terminals();
		rows[1].state = "finished";
		writeFileSync(registry, JSON.stringify(rows));
		const next = { id, review: second.number, text: "Explain the backend" };
		expect(api("objective.followUp", next).dispatch).toBe("sent");
		expect(terminals()[2].argv.at(-1)).toStartWith("$poteto-mode ");
		expect(terminals()[2].argv.at(-1)).toContain(next.text);
		expect(terminals()[2].argv.at(-1)).not.toContain(
			"Resume the recorded playbook",
		);
		expect(() =>
			api("objective.plan", {
				id,
				playbook: "Feature",
				followUpOf: first.number,
			}),
		).toThrow("different follow-up");
		api("objective.followUp", follow);
		expect(terminals()).toHaveLength(3);
		expect(terminals()[2].messages).toBeUndefined();
		expect(api("objective.gate", { id }).open).toBe(false);
		api("objective.plan", {
			id,
			revision: 2,
			playbook: "Investigation",
			followUpOf: second.number,
		});
		expect(api("objective.gate", { id }).open).toBe(true);
		const third = api("objective.finish", { id, body: "V3" });
		const again = { id, review: third.number, text: "Show the command output" };
		const held = terminals();
		held[2].status = { state: "blocked" };
		writeFileSync(registry, JSON.stringify(held));
		expect(api("objective.followUp", again).dispatch).toBe("pending");
		expect(() =>
			api("objective.plan", {
				id,
				playbook: "Investigation",
				followUpOf: third.number,
			}),
		).toThrow("dispatch");
		held[2].status = { state: "done" };
		held[2].loseReceipt = true;
		writeFileSync(registry, JSON.stringify(held));
		expect(api("objective.followUp", again).dispatch).toBe("unconfirmed");
		expect(api("objective.followUp", again).dispatch).toBe("unconfirmed");
		expect(terminals()[2].messages).toHaveLength(1);
	} finally {
		f.close();
	}
}, 30000);

test("stopping an objective closes execution and keeps its checkout and reviews until deletion", () => {
	const f = fixture();
	try {
		const { root, api } = f.repo("project");
		const p = { id: "export" };
		api("objective.add", { ...p, intent: "Export a patch" });
		const { workspace } = api("objective.start", p) as { workspace: string };
		const { number } = api("objective.finish", {
			...p,
			body: "Reviewed",
			deliverables: ["report"],
		}) as {
			number: number;
		};
		const { ref } = api("decision.ask", {
			...p,
			text: "Continue?",
			category: "authorization",
		}) as { ref: string };
		expect(() => api("objective.delete", p)).toThrow("Stop the objective");
		writeFileSync(join(workspace, "draft"), "unfinished edits");

		const second = f.connect(root);
		expect(second("objective.stop", p)).toMatchObject({
			status: "stopped",
			phase: "stopped",
			deliverables: ["report"],
			gate: { open: false },
		});
		expect(api("objective.stop", p)).toEqual(second("objective.get", p));
		expect(api("objective.list")).toMatchObject([{ ...p, phase: "stopped" }]);
		expect(api("result.get", p)).toMatchObject({ number, review: "Reviewed" });
		expect(api("inbox.list", { scope: "all" })).toMatchObject({ items: [] });
		expect(() => api("inbox.resolve", { ref, answer: "Yes" })).toThrow(
			"Unknown inbox item",
		);
		for (const method of [
			"objective.start",
			"objective.run",
			"objective.handoff",
			"objective.finish",
			"objective.plan",
			"objective.signal",
			"objective.followUp",
			"objective.note",
			"objective.context",
			"step.start",
			"worker.attach",
			"result.publish",
			"decision.ask",
			"objective.gate",
		]) {
			expect(() => api(method, p)).toThrow("stopped");
		}

		const receipt = { ...p, status: "deleted" };
		expect(second("objective.delete", p)).toEqual(receipt);
		expect(api("objective.delete", p)).toEqual(receipt);
		expect(api("objective.list")).toEqual([]);
		expect(readFileSync(join(workspace, "draft"), "utf8")).toBe(
			"unfinished edits",
		);
		for (const method of [
			"objective.get",
			"result.get",
			"objective.start",
			"objective.stop",
		]) {
			expect(() => api(method, p)).toThrow("Unknown objective");
		}
		expect(() =>
			api("objective.add", { ...p, intent: "Export a patch" }),
		).toThrow();
	} finally {
		f.close();
	}
});

test("deletion preserves visible prerequisite and source links and reserves deleted IDs", () => {
	const f = fixture();
	try {
		const { api } = f.repo("project");
		const parent = { id: "parent" },
			child = { id: "child" },
			related = { id: "related" };
		api("objective.add", { ...parent, intent: "Parent" });
		api("objective.add", { ...child, intent: "Child", waitsFor: [parent.id] });
		expect(() => api("objective.delete", parent)).toThrow(
			"referenced by child",
		);
		api("objective.signal", { ...parent, name: "built", evidence: "Compiled" });
		api("objective.stop", parent);
		expect(api("objective.gate", child)).toMatchObject({
			open: false,
			reasons: ["parent: prerequisite is stopped"],
		});
		api("objective.dependencies", {
			...child,
			waitsFor: [{ ...parent, when: "signal:built" }],
		});
		expect(api("objective.gate", child)).toMatchObject({
			open: true,
			proofs: [{ proof: "Compiled" }],
		});
		api("objective.dependencies", { ...child, waitsFor: [] });
		api("objective.add", {
			...related,
			intent: "Based on parent",
			source: parent.id,
		});
		expect(() => api("objective.delete", parent)).toThrow(
			"referenced by related",
		);
		api("objective.delete", related);
		expect(api("objective.stop", parent)).toMatchObject({ phase: "stopped" });
		api("objective.delete", parent);
		expect(() =>
			api("objective.dependencies", { ...child, waitsFor: [parent.id] }),
		).toThrow("Unknown prerequisite");
		expect(() =>
			api("objective.add", {
				id: "next",
				intent: "Based on parent",
				source: parent.id,
			}),
		).toThrow("Unknown objective");
	} finally {
		f.close();
	}
});

test("requeue preserves stopped work and gates, but cancels pending dispatch", () => {
	const f = fixture();
	try {
		const { api } = f.repo("project");
		const p = { id: "export" };
		api("objective.add", { id: "contract", intent: "Contract" });
		api("objective.add", { ...p, intent: "Export", waitsFor: ["contract"] });
		api("objective.note", { ...p, text: "Original scope", notify: false });
		api("dispatch.enqueue", p);
		api("objective.stop", p);
		const correction = {
			...p,
			previous: "stopped",
			confirm: true,
			reason: "Stopped the wrong row",
		};
		for (const change of [
			{ confirm: false },
			{ reason: "   " },
			{ previous: "active" },
		])
			expect(() =>
				api("objective.requeue", { ...correction, ...change }),
			).toThrow();
		expect(api("objective.requeue", correction)).toMatchObject({
			status: "queued",
			gate: { open: false },
			owner: null,
			notes: [
				{ text: "Original scope" },
				{
					kind: "requeue",
					text: "Requeued from stopped. Stopped the wrong row",
				},
			],
		});
		expect(() => api("objective.requeue", correction)).toThrow();
		expect(() => api("objective.run", p)).toThrow("blocked");
		api("objective.start", { id: "contract" });
		const { number } = api("objective.finish", {
			id: "contract",
			body: "Contract delivered.",
		}) as { number: number };
		api("objective.complete", { id: "contract", review: number });
		expect(() =>
			api("objective.requeue", {
				...correction,
				id: "contract",
				previous: "done",
			}),
		).toThrow();
		expect(api("dispatch.reconcile")).toEqual([]);
		expect(api("objective.start", p)).toMatchObject({ status: "active" });
		expect(() =>
			api("objective.requeue", { ...correction, previous: "active" }),
		).toThrow("owner");
	} finally {
		f.close();
	}
});

test("requeue requires a confirmed exit, checks workers and leaves launch to the operator", () => {
	const f = fixture();
	try {
		const { root } = f.repo("project");
		const { api, registry } = fakeOwners(f.temp, root);
		const p = { id: "export" };
		api("objective.add", { ...p, intent: "Export" });
		const correction = {
			...p,
			previous: "active",
			reason: "Session ended",
			confirm: true,
		};
		expect(() => api("objective.run", p)).toThrow();
		expect(() => api("objective.requeue", correction)).toThrow();
		api("objective.run", p);
		const { workspace } = api("objective.get", p);
		const [session] = JSON.parse(readFileSync(registry, "utf8"));
		const finished = { ...session, state: "finished" };
		for (const rows of [
			[session],
			[],
			[{ ...finished, labels: {} }],
			[session, finished],
			[finished, { address: "t2", state: "live", parent: session.address }],
		]) {
			writeFileSync(registry, JSON.stringify(rows));
			expect(() => api("objective.requeue", correction)).toThrow();
			expect(api("objective.get", p)).toMatchObject({
				status: "active",
				owner: { address: session.address },
			});
		}
		writeFileSync(registry, JSON.stringify([finished]));
		api("worker.attach", {
			...p,
			name: "external",
			provider: "web",
			address: "https://example.com",
		});
		expect(() => api("objective.requeue", correction)).toThrow("worker");
		api("worker.detach", { ...p, name: "external" });
		expect(api("objective.requeue", correction)).toMatchObject({
			status: "queued",
			workspace,
			owner: null,
		});
		expect(() =>
			api("objective.finish", { ...p, body: "Bypass launch" }),
		).toThrow("Start");
		expect(api("dispatch.reconcile")).toEqual([]);
		expect(JSON.parse(readFileSync(registry, "utf8"))).toEqual([finished]);
		expect(api("objective.run", p)).toMatchObject({ address: "t2" });
		expect(api("objective.get", p)).toMatchObject({
			status: "active",
			workspace,
		});
		api("objective.stop", p);
		const stopped = { ...correction, previous: "stopped" };
		const retired = JSON.parse(readFileSync(registry, "utf8"));
		writeFileSync(
			registry,
			JSON.stringify([
				...retired,
				{ address: "t3", state: "live", parent: session.address },
			]),
		);
		expect(() => api("objective.requeue", stopped)).toThrow("worker");
		writeFileSync(registry, JSON.stringify(retired));
		expect(api("objective.requeue", stopped)).toMatchObject({
			status: "queued",
			workspace,
		});
		api("objective.start", p);
		api("objective.stop", p);
		expect(() => api("objective.requeue", stopped)).toThrow("owner");
	} finally {
		f.close();
	}
});

test("stop and delete retire verified owners, recover uncertain launches, and leave linked workers running", () => {
	const f = fixture();
	try {
		const { root } = f.repo("project");
		const { api, registry } = fakeOwners(f.temp, root);
		const p = { id: "active" };
		api("objective.add", { ...p, intent: "Fix export" });
		expect(() => api("objective.run", { ...p, runtime: "codex" })).toThrow();
		const sessions = JSON.parse(readFileSync(registry, "utf8"));
		const original = { ...sessions[0].labels };
		sessions.push({
			...sessions[0],
			address: "t2",
			name: "worker",
			labels: {},
		});
		sessions[0].labels = {};
		writeFileSync(registry, JSON.stringify(sessions));
		api("worker.attach", {
			...p,
			name: "worker",
			provider: "herdr",
			address: "t2",
		});
		expect(() => api("objective.stop", p)).toThrow("ownership changed");
		expect(api("objective.get", p).status).toBe("active");
		sessions[0].labels = original;
		const address = sessions[0].address;
		sessions[0].state = "unknown";
		writeFileSync(registry, JSON.stringify(sessions));
		expect(() => api("objective.stop", p)).toThrow("address and state");
		sessions[0].state = "live";
		sessions[0].address = "worker";
		writeFileSync(registry, JSON.stringify(sessions));
		expect(() => api("objective.stop", p)).toThrow("address and state");
		sessions[0].address = address;
		writeFileSync(registry, JSON.stringify(sessions));
		expect(api("objective.stop", p)).toMatchObject({
			status: "stopped",
			owner: null,
		});
		expect(
			JSON.parse(readFileSync(registry, "utf8")).map(
				(s: { state: string }) => s.state,
			),
		).toEqual(["finished", "live"]);

		const done = { id: "completed" };
		api("objective.add", { ...done, intent: "Review export" });
		api("objective.run", { ...done, runtime: "codex" });
		const review = api("objective.finish", {
			...done,
			body: "Accepted change",
		}).number;
		api("objective.complete", { ...done, review });
		expect(api("objective.delete", done)).toMatchObject({ status: "deleted" });
		expect(
			JSON.parse(readFileSync(registry, "utf8")).map(
				(s: { state: string }) => s.state,
			),
		).toEqual(["finished", "live", "finished"]);
	} finally {
		f.close();
	}
});

test("recurring friction can propose a practice again after its objective is deleted", () => {
	const f = fixture();
	try {
		const { api } = f.repo("factory");
		function reportFriction(id: string) {
			api("objective.add", { id, intent: id });
			api("objective.start", { id });
			api("objective.plan", { id, playbook: "feature" });
			api("objective.note", {
				id,
				kind: "friction",
				category: "setup",
				notify: false,
				cause: "missing-fixture",
				text: "Missing fixture",
				practice: "Seed the fixture",
			});
		}
		reportFriction("first");
		reportFriction("second");
		expect(api("inbox.list")).toMatchObject({
			items: [{ objective: "second", kind: "improvement" }],
		});
		api("objective.stop", { id: "second" });
		api("objective.delete", { id: "second" });
		reportFriction("third");
		const { items } = api("inbox.list") as {
			items: { ref: string; objective: string }[];
		};
		expect(items.map((i) => i.objective)).toEqual(["third"]);
		api("inbox.resolve", { ref: items[0].ref, answer: "private" });
		api("objective.stop", { id: "third" });
		expect(api("improvement.metrics")).toMatchObject([{ adoption: "private" }]);
	} finally {
		f.close();
	}
});
