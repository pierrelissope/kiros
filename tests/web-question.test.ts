import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Kiros } from "../src/core";
import { git } from "../src/project";
import { PullRequests } from "../src/pull-requests";
import { checkReviewTemplate } from "../src/review";
import { clarify } from "../src/web-question";

test("the bundled review template passes and missing styles fail", () => {
	const html = readFileSync(
		resolve(
			import.meta.dir,
			"../skills/kiros-feature-review/review-template.html",
		),
		"utf8",
	);
	checkReviewTemplate(html);
	expect(() =>
		checkReviewTemplate(html.replace("--page:", "--other:")),
	).toThrow("review-template.html");
});

test("questions fork only the current owner, with or without a pending decision", async () => {
	const root = mkdtempSync(join(tmpdir(), "kiros-question-test-"));
	const path = process.env.PATH;
	const home = process.env.KIROS_HOME;
	process.env.KIROS_HOME = join(root, "catalog");
	git(root, "init", "-q");
	const core = new Kiros(root);
	const db = new Database(join(core.state, "core.sqlite3"));
	try {
		const id = "test";
		core.call({ method: "objective.add", params: { id, intent: "Example" } });
		db.query("UPDATE objectives SET workspace=?,status='active'").run(
			core.root,
		);
		db.query(
			"INSERT INTO owners(objective,token,runtime,checkpoint,address) VALUES('test','a','codex','','t1')",
		).run();
		const session = crypto.randomUUID();
		const register = Bun.spawnSync(
			[process.execPath, resolve(import.meta.dir, "../src/cli.ts"), "show", id],
			{
				cwd: root,
				env: { ...process.env, CODEX_THREAD_ID: session, HC_TERMINAL_ID: "t1" },
			},
		);
		expect(register.exitCode).toBe(0);
		for (const runtime of ["codex", "claude"])
			writeFileSync(join(root, runtime), '#!/bin/sh\nprintf "%s" "$*"\n', {
				mode: 0o755,
			});
		process.env.PATH = `${root}:${path}`;
		const request = { id, owner: "a", history: [], question: "Why?" };
		expect((await clarify(core, request)).answer).toContain(
			`fork ${session} -`,
		);
		db.exec(
			"UPDATE owners SET retired=1; INSERT INTO owners(objective,token,runtime,checkpoint,address) VALUES('test','b','claude','','t2'); INSERT INTO owner_sessions VALUES('b','second-session')",
		);
		await expect(clarify(core, request)).rejects.toThrow("Worker changed");
		const { ref } = core.call({
			method: "decision.ask",
			params: { id, text: "Continue?", evidence: "Ready" },
		}) as { ref: string };
		const current = { ...request, owner: "b", ref, revision: 0 };
		expect((await clarify(core, current)).answer).toContain(
			"--resume second-session --fork-session",
		);
		expect(
			core.call({ method: "objective.gate", params: { id } }),
		).toMatchObject({ open: false });
		await expect(clarify(core, { ...current, revision: 1 })).rejects.toThrow(
			"decision has changed",
		);
	} finally {
		process.env.PATH = path;
		if (home === undefined) delete process.env.KIROS_HOME;
		else process.env.KIROS_HOME = home;
		db.close();
		core.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("one pass drains all pending PRs and backfills cached merge dates", async () => {
	const dir = mkdtempSync(join(tmpdir(), "kiros-queue-test-"));
	const path = process.env.PATH;
	const db = new Database(":memory:");
	const prs = new PullRequests(db, dir);
	prs.start(false);
	try {
		writeFileSync(
			join(dir, "gh"),
			`#!/bin/sh
echo '{"state":"MERGED","mergedAt":"2026-01-02T10:00:00Z"}'
`,
			{ mode: 0o755 },
		);
		process.env.PATH = dir;
		const url = (n: number) => `https://github.com/example/project/pull/${n}`;
		db.query("INSERT INTO pull_request_observations VALUES(?,?,1,1)").run(
			url(8),
			JSON.stringify({ state: "merged", reason: null }),
		);
		for (let i = 1; i <= 8; i++) prs.read(i, url(i));
		const count = () =>
			db
				.query(
					"SELECT count(*) AS n FROM pull_request_observations WHERE checkedAt>1",
				)
				.get() as { n: number };
		for (let attempt = 0; attempt < 100 && count().n < 8; attempt++)
			await Bun.sleep(20);
		expect(count().n).toBe(8);
		expect(prs.read(8, url(8))).toMatchObject({
			mergedAt: "2026-01-02T10:00:00Z",
		});
	} finally {
		prs.close();
		process.env.PATH = path;
		db.close();
		rmSync(dir, { recursive: true, force: true });
	}
});

test("both private provider forks receive ordered original images and text specs", async () => {
	const root = mkdtempSync(join(tmpdir(), "kiros-question-files-"));
	const previousPath = process.env.PATH;
	const catalog = process.env.KIROS_HOME;
	process.env.KIROS_HOME = join(root, "catalog");
	git(root, "init", "-q");
	const core = new Kiros(root);
	const db = new Database(join(core.state, "core.sqlite3"));
	try {
		const png = Buffer.from(
			"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aLuoAAAAASUVORK5CYII=",
			"base64",
		);
		const other = Buffer.concat([png, Buffer.from("unique fixture bytes")]);
		const first = core.attachments.save("one.png", png);
		const second = core.attachments.save("two.png", other);
		const spec = core.attachments.save(
			"spec.md",
			Buffer.from("Private spec in original bytes."),
		);
		const question = `Before [attachment:${first.id}]\\nMiddle [attachment:${spec.id}]\\nAfter [attachment:${second.id}]`;
		core.call({
			method: "objective.add",
			params: { id: "fork", intent: "Fixture" },
		});
		db.query("UPDATE objectives SET workspace=?,status='active'").run(
			core.root,
		);
		db.exec(
			"INSERT INTO owners(objective,token,runtime,checkpoint,address) VALUES('fork','a','codex','','t1'); INSERT INTO owner_sessions VALUES('a','fixture-session')",
		);
		for (const runtime of ["codex", "claude"]) {
			const script = `#!${process.execPath}
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const argv = process.argv.slice(2);
const input = (await Bun.stdin.text()).trim();
const claude = ${runtime === "claude"};
const guidance = claude ? argv[argv.indexOf("--system-prompt") + 1] : input.split("\\n")[0];
assert.ok(guidance.includes("Write in plain English"));
assert.ok(guidance.includes("Answer in the language of the question"));
const blocks = claude ? JSON.parse(input).message.content : [];
const message = JSON.parse(claude ? blocks[0].text : input.slice(input.indexOf("\\n") + 1));
assert.equal(message.question, ${JSON.stringify(question)});
assert.deepEqual(message.images.map(({ marker }) => marker), ${JSON.stringify([first, second].map(({ id }) => `[attachment:${id}]`))});
assert.equal(message.specifications[0].text, "Private spec in original bytes.");
assert.equal(message.specifications[0].marker, "[attachment:${spec.id}]");
const received = claude ? blocks.slice(1).map(({ source }) => source.data)
  : argv.flatMap((arg, index) => arg === "--image" ? [readFileSync(argv[index + 1]).toString("base64")] : []);
assert.deepEqual(received, ${JSON.stringify([png, other].map((image) => image.toString("base64")))});
assert.ok(claude ? argv.includes("--no-session-persistence") && argv.includes("stream-json") : argv.includes("read-only") && argv.includes("--ephemeral"));
console.log(claude ? JSON.stringify({ type: "result", result: "Read original files" }) : "Read original files");
`;
			writeFileSync(join(root, runtime), script, { mode: 0o755 });
			process.env.PATH = `${root}:/usr/bin:/bin`;
			db.query("UPDATE owners SET runtime=?").run(runtime);
			expect(
				await clarify(core, {
					id: "fork",
					owner: "a",
					history: [],
					question,
					fileIds: [second.id, spec.id, first.id],
				}),
			).toEqual({ answer: "Read original files" });
		}
		rmSync(core.attachments.file(first));
		await expect(
			clarify(core, {
				id: "fork",
				owner: "a",
				history: [],
				question,
				fileIds: [first.id],
			}),
		).rejects.toThrow("missing");
	} finally {
		process.env.PATH = previousPath;
		if (catalog === undefined) delete process.env.KIROS_HOME;
		else process.env.KIROS_HOME = catalog;
		db.close();
		core.close();
		rmSync(root, { recursive: true, force: true });
	}
});
