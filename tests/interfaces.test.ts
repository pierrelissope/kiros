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
import { git } from "../src/project";
import { serve } from "../src/server";
import { serveWeb } from "../src/web";

test("the CLI manages private practices using their current revisions", () => {
	const root = mkdtempSync(join(tmpdir(), "kiros-cli-"));
	const entry = resolve(import.meta.dir, "../src/cli.ts");
	const cli = (...args: string[]) =>
		Bun.spawnSync([process.execPath, entry, "private-practice", ...args], {
			cwd: root,
		});
	const call = (...args: string[]) => {
		const result = cli(...args);
		if (result.exitCode !== 0) throw Error(result.stderr.toString());
		return JSON.parse(result.stdout.toString());
	};
	try {
		git(root, "init", "-q");
		expect(call("list")).toEqual([]);
		const first = call(
			"add",
			"Use the local fixture.\nClean up after the test.",
		);
		const id = String(first.id);
		const revision = String(first.revision);
		expect(call("list")).toEqual([first]);
		const updated = call("update", id, revision, "Use a fresh fixture.");
		expect(updated).toEqual({
			id: first.id,
			revision: first.revision + 1,
			text: "Use a fresh fixture.",
		});
		expect(cli("delete", id, revision).exitCode).toBe(1);
		expect(call("list")).toEqual([updated]);
		expect(call("delete", id, String(updated.revision))).toEqual({
			deleted: true,
		});
		expect(call("list")).toEqual([]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("the CLI stops an objective and deletes it without discarding local edits", () => {
	const root = mkdtempSync(join(tmpdir(), "kiros-cli-"));
	const entry = resolve(import.meta.dir, "../src/cli.ts");
	const cli = (...args: string[]) =>
		Bun.spawnSync([process.execPath, entry, ...args], { cwd: root });
	try {
		git(root, "init", "-q");
		git(
			root,
			"-c",
			"user.name=Tester",
			"-c",
			"user.email=t@localhost",
			"commit",
			"-qm",
			"base",
			"--allow-empty",
		);
		expect(cli("setup", "--local").exitCode).toBe(0);
		const id = cli("add", "Keep my edits").stdout.toString().split(" ")[0];
		const started = cli("start", id);
		expect(started.exitCode).toBe(0);
		const workspace = started.stdout.toString().match(/^Checkout: (.+)$/m)?.[1];
		if (!workspace) throw Error("Missing checkout in kiros start output.");
		const edit = join(workspace, "in-progress.txt");
		writeFileSync(edit, "unfinished work");
		expect(cli("delete", id).exitCode).toBe(1);
		expect(cli("stop", id).stdout.toString()).toContain(`${id}  stopped`);
		expect(cli("wait", id).exitCode).toBe(1);
		expect(cli("delete", id).stdout.toString()).toContain(
			`Deleted objective ${id}.`,
		);
		expect(cli("list").stdout.toString().trim()).toBe("No objectives yet.");
		expect(cli("show", id).exitCode).toBe(1);
		expect(readFileSync(edit, "utf8")).toBe("unfinished work");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("the skill transport and a frontend share a report, patch and PR artifact", async () => {
	const temp = mkdtempSync(join(tmpdir(), "ki-"));
	const root = join(temp, "r");
	mkdirSync(root);
	git(root, "init", "-q", "-b", "main");
	git(root, "config", "user.name", "Reviewer");
	git(root, "config", "user.email", "kiros@localhost");
	git(root, "commit", "-qm", "init", "--allow-empty");
	const core = new Kiros(root);
	const { server, unix } = serve(core);
	const web = serveWeb(core);
	const api = async (method: string, params = {}) => {
		const response = await fetch("http://localhost/api", {
			unix,
			method: "POST",
			body: JSON.stringify({ method, params }),
		});
		if (!response.ok) throw Error(await response.text());
		return response.json();
	};
	const entry = resolve(import.meta.dir, "../src/cli.ts");
	function cli(args: string[], env: Record<string, string> = {}) {
		const child = Bun.spawnSync([process.execPath, entry, ...args], {
			cwd: root,
			env: { ...Bun.env, ...env },
		});
		if (child.exitCode) throw Error(child.stderr.toString());
		return child.stdout.toString();
	}
	try {
		await api("project.configure", {
			practices: {
				delivery: "report",
				checks: [],
				instructions: "Use our tests",
			},
		});
		for (const format of ["report", "pr"]) {
			const row = {
				id: cli([
					"add",
					"Investigate exports",
					...(format === "pr" ? ["pr", "report"] : ["report"]),
				]).split(" ")[0],
			};
			const started = await api("objective.start", { id: row.id });
			if (format === "pr") {
				writeFileSync(join(started.workspace, "out"), "fixed");
				git(started.workspace, "add", "out");
				git(
					started.workspace,
					"commit",
					"-qm",
					"fix(export): handle empty exports",
				);
			}
			const body =
				"## Why\n\nEmpty exports should work.\n\n## How\n\nReturn an empty result.";
			const reviewFile = join(temp, "review.md");
			writeFileSync(reviewFile, body);
			const prHtml =
				"<p data-kiros-review-pr hidden><a>Pull request</a></p><h1>Exports</h1><p data-kiros-review-pr hidden><a>Pull request</a></p>";
			const htmlFile = join(temp, "review.html");
			if (format === "report") {
				const params = { id: row.id, body };
				const legacy = await api("objective.finish", params);
				await expect(
					api("objective.finish", { ...params, html: " \n" }),
				).rejects.toThrow("HTML review must be a non-empty string.");
				const html = "\n<!doctype html><h1>Vérifier les exports</h1>\n";
				writeFileSync(htmlFile, html);
				cli(["finish", row.id, reviewFile, "--html", htmlFile]);
				rmSync(htmlFile);
				const saved = await api("result.get", { id: row.id });
				expect(saved.number).not.toBe(legacy.number);
				expect(saved.html).toBe(html);
				expect(cli(["review", row.id])).toContain(
					`/review?objective=${row.id}&number=${saved.number}`,
				);
				const updated = await api("objective.finish", {
					...params,
					html: "<h1>Updated exports</h1>",
				});
				expect(updated.number).not.toBe(saved.number);
				expect(
					await api("result.get", { id: row.id, number: saved.number }),
				).toMatchObject({ html, review: body });
				expect(cli(["review", row.id, String(legacy.number)])).not.toContain(
					"HTML review:",
				);
			} else {
				writeFileSync(htmlFile, prHtml);
				const benchmark = join(temp, "benchmark.md");
				writeFileSync(benchmark, "Median export time fell from 5 s to 1 s.");
				expect(() => cli(["finish", row.id, reviewFile, "--as", "pr"])).toThrow(
					"Missing requested deliverables: report",
				);
				cli([
					"finish",
					row.id,
					reviewFile,
					"--html",
					htmlFile,
					"--as",
					"pr",
					"--report",
					benchmark,
				]);
				rmSync(benchmark);
				expect(cli(["review", row.id])).toContain("Median export time fell");
			}
			expect(cli(["review", row.id])).toContain(body);
			if (format === "report") {
				expect(cli(["patch", row.id])).toBe("");
				continue;
			}
			git(
				root,
				"remote",
				"add",
				"origin",
				"https://github.com/example/kiros-test.git",
			);
			// Exercise pushes against a bare Git remote and capture the gh adapter request.
			const bare = join(temp, "remote.git");
			git(temp, "init", "--bare", "-q", bare);
			const realGit = Bun.which("git");
			writeFileSync(
				join(temp, "git"),
				'#!/bin/sh\nif [ "$1" = push ]; then shift 2; exec "$TEST_GIT" push "$TEST_REMOTE" "$@"; fi\nexec "$TEST_GIT" "$@"\n',
				{ mode: 0o755 },
			);
			writeFileSync(
				join(temp, "gh"),
				'#!/bin/sh\ncase "$2" in list) echo "[]";; create) cat > "$TEST_BODY"; echo https://github.com/example/kiros-test/pull/1;; *) exit 2;; esac\n',
				{ mode: 0o755 },
			);
			const artifact = join(temp, "pr.md");
			const env = {
				PATH: `${temp}:${Bun.env.PATH}`,
				TEST_GIT: String(realGit),
				TEST_REMOTE: bare,
				TEST_BODY: artifact,
			};
			const before = await api("result.get", { id: row.id });
			const reviewAddress = new URL("/review", web.address);
			reviewAddress.searchParams.set("objective", row.id);
			reviewAddress.searchParams.set("number", String(before.number));
			expect(await (await fetch(reviewAddress)).text()).toBe(prHtml);
			const url = cli(["publish", row.id], env).trim();
			expect(url).toBe("https://github.com/example/kiros-test/pull/1");
			const result = await api("result.get", { id: row.id });
			expect(result.html).toBe(prHtml);
			const rendered = prHtml.replaceAll(
				" hidden><a>",
				`><a href="${url}" target="_blank" rel="noopener noreferrer">`,
			);
			expect(await (await fetch(reviewAddress)).text()).toBe(rendered);
			reviewAddress.searchParams.set("download", "1");
			expect(await (await fetch(reviewAddress)).text()).toBe(rendered);
			expect(git(bare, "rev-parse", `refs/heads/kiros/${row.id}`).trim()).toBe(
				result.head,
			);
			expect(readFileSync(artifact, "utf8")).toContain(result.head);
			expect(readFileSync(artifact, "utf8")).toContain(body);
			expect(readFileSync(artifact, "utf8")).toContain(
				"Median export time fell",
			);
			expect(cli(["review", row.id])).toContain(url);
			expect(result.deliverables).toEqual([
				{ kind: "pr" },
				{
					kind: "report",
					title: "benchmark.md",
					body: "Median export time fell from 5 s to 1 s.",
				},
			]);
			expect(
				(
					await api("objective.finish", {
						id: row.id,
						body,
						html: prHtml,
						deliverables: result.deliverables,
					})
				).number,
			).toBe(result.number);
			writeFileSync(join(started.workspace, "out"), "amended");
			git(
				started.workspace,
				"commit",
				"-qam",
				"Investigate exports",
				"--amend",
			);
			await api("objective.finish", { id: row.id, body: "Updated review" });
			writeFileSync(
				join(temp, "gh"),
				`#!/bin/sh
case "$2" in list) echo '[{"url":"https://github.com/example/kiros-test/pull/1","isCrossRepository":false}]';; edit) cat > "$TEST_BODY";; *) exit 2;; esac
`,
				{ mode: 0o755 },
			);
			expect(cli(["publish", row.id], env).trim()).toBe(url);
			expect(readFileSync(artifact, "utf8")).toContain("Updated review");
			expect(git(bare, "rev-parse", `refs/heads/kiros/${row.id}`).trim()).toBe(
				git(started.workspace, "rev-parse", "HEAD").trim(),
			);
		}
	} finally {
		await server.stop(true);
		await web.server.stop(true);
		core.close();
		rmSync(temp, { recursive: true, force: true });
	}
});

test("requested and default PRs publish only after a passing review", () => {
	const temp = mkdtempSync(join(tmpdir(), "kiros-publish-"));
	try {
		const root = join(temp, "project");
		const remote = join(temp, "remote.git");
		const origin = "https://github.com/example/kiros-test.git";
		const ghCalls = join(temp, "gh-calls");
		const pushes = join(temp, "pushes");
		const ownerPrompt = join(temp, "owner-prompt");
		const url = "https://github.com/example/kiros-test/pull/1";
		const entry = resolve(import.meta.dir, "../src/cli.ts");
		mkdirSync(root);
		git(root, "init", "-q", "-b", "main");
		git(root, "config", "user.name", "Reviewer");
		git(root, "config", "user.email", "kiros@localhost");
		git(root, "commit", "-qm", "base", "--allow-empty");
		git(temp, "init", "-q", "--bare", remote);
		git(root, "remote", "add", "origin", origin);
		writeFileSync(
			join(temp, "git"),
			`#!/bin/sh
if [ "$1" = push ]; then
	printf '%s\\n' "$*" >> "$TEST_PUSHES"
	shift 2
	exec "$TEST_GIT" push "$TEST_REMOTE" "$@"
fi
exec "$TEST_GIT" "$@"
`,
			{ mode: 0o755 },
		);
		writeFileSync(join(temp, "codex"), "#!/bin/sh\nexit 0", { mode: 0o755 });
		writeFileSync(
			join(temp, "hc"),
			`#!${process.execPath}
import { writeFileSync } from "node:fs";
const [command, ...args] = process.argv.slice(2);
if (command === "get") {
	console.error(JSON.stringify({ error: { kind: "not_found" } }));
	process.exit(1);
}
if (command !== "run") process.exit(2);
writeFileSync(process.env.TEST_OWNER_PROMPT, args.at(-1));
console.log(JSON.stringify({ address: "t1", state: "live" }));
`,
			{ mode: 0o755 },
		);
		writeFileSync(
			join(temp, "gh"),
			`#!${process.execPath}
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
const calls = process.env.TEST_GH_CALLS;
const head = args[args.indexOf("--head") + 1];
const created = existsSync(calls) && readFileSync(calls, "utf8").trim().split("\\n")
	.map((line) => JSON.parse(line))
	.some((call) => call[1] === "create" && call[call.indexOf("--head") + 1] === head);
appendFileSync(calls, JSON.stringify(args) + "\\n");
if (args[1] === "list") console.log(JSON.stringify(created ? [{ url: "${url}", isCrossRepository: false }] : []));
else if (args[1] === "create" || args[1] === "edit") {
	writeFileSync(calls + ".body", await Bun.stdin.text());
	if (args[1] === "create") console.log("${url}");
} else process.exit(2);
`,
			{ mode: 0o755 },
		);
		function run(args: string[], input?: unknown) {
			return Bun.spawnSync([process.execPath, entry, ...args], {
				cwd: root,
				env: {
					...Bun.env,
					PATH: `${temp}:${Bun.env.PATH}`,
					KIROS_HOME: join(temp, "catalog"),
					GIT_ALLOW_PROTOCOL: "file",
					TEST_GIT: String(Bun.which("git")),
					TEST_REMOTE: remote,
					TEST_OWNER_PROMPT: ownerPrompt,
					TEST_GH_CALLS: ghCalls,
					TEST_PUSHES: pushes,
				},
				stdin:
					input === undefined ? undefined : Buffer.from(JSON.stringify(input)),
			});
		}
		function cli(args: string[], input?: unknown) {
			const result = run(args, input);
			if (result.exitCode) throw Error(result.stderr.toString());
			return result.stdout.toString();
		}
		const api = (method: string, params: object) =>
			JSON.parse(cli(["api"], { method, params }));
		const expectNoRemoteWrites = () => {
			expect(git(remote, "for-each-ref")).toBe("");
			expect(Bun.file(ghCalls).size).toBe(0);
			expect(Bun.file(pushes).size).toBe(0);
		};
		cli(["setup", "--local"]);
		const intent = "Handle empty exports and open a PR for review.";
		const ids = [
			cli(["add", "Handle empty exports", "pr"]).split(" ")[0],
			cli(["add", intent]).split(" ")[0],
			cli(["add", "Fix missing CSV headers", "pr"]).split(" ")[0],
			cli(["add", "Handle empty CSV exports"]).split(" ")[0],
		];
		expectNoRemoteWrites();
		const prTitle = "fix(export): handle empty exports";
		const planTitle = "Handle empty CSV exports";
		for (const [index, id] of ids.entries()) {
			expect(api("objective.get", { id }).requestedDeliverables).toEqual(
				index === 0 || index === 2 ? ["pr"] : [],
			);
			cli(["run", id, "codex"]);
			expect(() => api("result.publish", { id })).toThrow("No saved result");
			expectNoRemoteWrites();
			const prompt = readFileSync(ownerPrompt, "utf8");
			expect(prompt).toContain(
				"Plan a PR by default for repository changes to integrate.",
			);
			expect(prompt).toContain(
				"Honor explicit alternate delivery instructions, such as import only or no PR.",
			);
			expect(prompt).toContain(
				"If there is no patch, remove any default PR from the plan before finishing.",
			);
			expect(prompt).toContain(
				"Call result.publish without asking again only after objective.finish saves a passing review with a PR deliverable and a non-empty patch.",
			);
			expect(prompt).toContain(
				"Follow the repository's merge policy separately.",
			);
			api("objective.plan", {
				id,
				...(index === 0 || index === 2 ? { title: planTitle } : {}),
				requestedDeliverables: index === 3 ? [] : ["pr"],
				deliverables: ["pr"],
				playbook: "bug-fix",
				steps: [{ id: "change", title: "Handle empty results" }],
			});
			const view = api("objective.get", { id });
			expect(view.deliverables).toEqual(["pr"]);
			expect(view.requestedDeliverables).toEqual(index === 3 ? [] : ["pr"]);
			api("step.start", { id, step: "change" });
			const { workspace } = api("objective.get", { id });
			writeFileSync(join(workspace, "export.txt"), "empty export");
			git(workspace, "add", "export.txt");
			git(
				workspace,
				"commit",
				"-qm",
				index === 1 ? intent : "fix(export): write empty export",
			);
			api("step.done", { id, step: "change", evidence: "Fixture commit" });
			const body = "Empty exports return an empty result.";
			const review = join(temp, "review.md");
			writeFileSync(review, body);
			if (index === 3) {
				expect(
					run(["finish", id, review, "--as", "pr", "--check", "false"])
						.exitCode,
				).toBe(1);
				expect(() => api("result.publish", { id })).toThrow(
					"Refresh the review and resolve failing checks before publishing.",
				);
				expectNoRemoteWrites();
			}
			cli(["finish", id, review, "--as", "pr"]);
			expectNoRemoteWrites();
			api("objective.finish", {
				id,
				body,
				deliverables: [
					{
						kind: "pr",
						title: [prTitle, intent, "Unusable\nPR title", prTitle][index],
					},
				],
			});
			expectNoRemoteWrites();
		}
		const [id, prose, planned, defaultPr] = ids;
		for (const { intent, deliverables, error } of [
			{
				intent: "Fix export in the local checkout. Deliver a patch only.",
				deliverables: ["patch"],
				error: "This review has no PR deliverable.",
			},
			{
				intent: "Investigate the empty export mentioned in a PR.",
				deliverables: ["pr"],
				error: "The objective contains no code changes.",
			},
		]) {
			const id = cli(["add", intent]).split(" ")[0];
			const { workspace } = api("objective.start", { id });
			if (deliverables.includes("patch")) {
				writeFileSync(join(workspace, "export.txt"), "empty export");
				git(workspace, "add", "export.txt");
				git(workspace, "commit", "-qm", "fix(export): write empty export");
			}
			api("objective.plan", {
				id,
				playbook: "bug-fix",
				deliverables,
				steps: [{ id: "inspect", title: "Inspect exports" }],
			});
			api("step.start", { id, step: "inspect" });
			api("step.done", { id, step: "inspect", evidence: "Inspected fixture" });
			const result = api("objective.finish", { id, body: "Reviewed exports" });
			expect(Boolean(result.patch)).toBe(deliverables.includes("patch"));
			expect(() => api("result.publish", { id })).toThrow(error);
			expectNoRemoteWrites();
		}
		expect(api("result.publish", { id }).url).toBe(url);
		const calls = () =>
			readFileSync(ghCalls, "utf8")
				.trim()
				.split("\n")
				.map((line) => JSON.parse(line) as string[]);
		const create = calls().find((args) => args[1] === "create") ?? [];
		expect(create).toContain("--draft");
		expect(create[create.indexOf("--title") + 1]).toBe(prTitle);
		const publishedBody = readFileSync(`${ghCalls}.body`, "utf8");
		expect(cli(["publish", id]).trim()).toBe(url);
		expect(readFileSync(`${ghCalls}.body`, "utf8")).toBe(publishedBody);
		expect(calls().map((args) => args[1])).toEqual([
			"list",
			"create",
			"list",
			"edit",
		]);
		expect(calls()[3]).not.toContain("--title");
		const previousPushes = readFileSync(pushes, "utf8");
		const rejected = run(["publish", prose]);
		expect(rejected.stderr.toString()).toContain("PR title");
		expect(rejected.exitCode).toBe(1);
		expect(readFileSync(pushes, "utf8")).toBe(previousPushes);
		expect(git(remote, "for-each-ref", "--format=%(refname)")).toBe(
			`refs/heads/kiros/${id}\n`,
		);
		expect(
			calls()
				.slice(4)
				.every((args) => args[1] === "list"),
		).toBe(true);

		const { workspace } = api("objective.get", { id: prose });
		const subject = "fix(export): return an empty result";
		git(workspace, "commit", "--amend", "-qm", subject);
		cli(["finish", prose, join(temp, "review.md"), "--as", "pr"]);
		expect(api("result.publish", { id: prose }).url).toBe(url);
		const legacyCreate = calls().at(-1) ?? [];
		expect(legacyCreate[1]).toBe("create");
		expect(legacyCreate[legacyCreate.indexOf("--title") + 1]).toBe(subject);
		expect(cli(["publish", planned]).trim()).toBe(url);
		const plannedCreate = calls().at(-1) ?? [];
		expect(plannedCreate[1]).toBe("create");
		expect(plannedCreate[plannedCreate.indexOf("--title") + 1]).toBe(planTitle);
		const published = api("result.publish", { id: defaultPr });
		expect(published.url).toBe(url);
		const defaultCreate = calls().at(-1) ?? [];
		expect(defaultCreate[1]).toBe("create");
		expect(defaultCreate).toContain("--draft");
		expect(
			git(remote, "rev-parse", `refs/heads/kiros/${defaultPr}`).trim(),
		).toBe(published.head);
	} finally {
		rmSync(temp, { recursive: true, force: true });
	}
}, 15_000);
