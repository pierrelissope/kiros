import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Kiros } from "../src/core";
import { git } from "../src/project";

test("the agent can merge only a verified, eligible PR that GitHub reports ready", () => {
	const root = mkdtempSync(join(tmpdir(), "kiros-merge-"));
	const github = join(root, "fixture");
	const calls = join(root, "calls");
	const cliPath = resolve(import.meta.dir, "../src/cli.ts");
	const cli = (...args: string[]) =>
		Bun.spawnSync([process.execPath, cliPath, ...args], {
			cwd: root,
			env: {
				...Bun.env,
				PATH: `${root}:${Bun.env.PATH}`,
				GIT_ALLOW_PROTOCOL: "file",
				KIROS_HOME: join(root, "catalog"),
			},
		});
	git(root, "init", "-q", "-b", "main");
	git(root, "config", "user.name", "Operator");
	git(root, "config", "user.email", "operator@localhost");
	git(root, "commit", "-qm", "base", "--allow-empty");
	git(
		root,
		"remote",
		"add",
		"origin",
		"https://github.com/example/project.git",
	);
	const base = git(root, "rev-parse", "HEAD").trim();
	const core = new Kiros(root);
	const id = "release";
	const api = (method: string, params = {}) =>
		core.call({ method, params: { id, ...params } });
	try {
		api("project.configure", {
			storage: "local",
			practices: { instructions: "", checks: ["true"] },
		});
		api("objective.add", {
			intent: "Update release notes",
			deliverables: ["pr"],
		});
		const { workspace } = api("objective.start") as { workspace: string };
		writeFileSync(join(workspace, "release.md"), "Release notes\n");
		git(workspace, "add", "release.md");
		git(workspace, "commit", "-qm", "docs: update release notes");
		const html =
			"<h1>Updated notes</h1><h2>Verification</h2><p data-kiros-review-evidence>Checked the fixture.</p><dl><dt>Risk</dt><dd data-kiros-review-risk>Static release notes.</dd></dl>";
		const { head } = api("objective.finish", {
			body: "Updated notes.",
			html,
		}) as {
			head: string;
		};
		const disabled = cli("risk-policy", "show");
		expect(disabled.exitCode).toBe(0);
		expect(JSON.parse(disabled.stdout.toString())).toEqual({
			mergeBelow: null,
			lowRiskPaths: [],
			mode: "observe",
			humanReviewPaths: [],
			disabledLevels: [],
		});
		writeFileSync(calls, "");
		writeFileSync(
			join(root, "gh"),
			`#!${process.execPath}
import { appendFileSync, readFileSync } from "node:fs";
const args = process.argv.slice(2);
const fixture = JSON.parse(readFileSync(${JSON.stringify(github)}, "utf8"));
const log = ${JSON.stringify(calls)};
appendFileSync(log, JSON.stringify(args) + "\\n");
if (args[0] === "pr" && args[1] === "view") {
  const reads = readFileSync(log, "utf8").split("\\n").filter((line) => line.includes('"view"'));
  console.log(JSON.stringify(reads.length === 2 ? { ...fixture.pr, ...fixture.changed } : fixture.pr));
} else if (args.some((arg) => arg.includes("/rules/branches/"))) {
  console.log(JSON.stringify(fixture.rules));
} else if (args.includes("PUT")) {
  if (fixture.pr.loseMergeResponse) process.exit(1);
  console.log(JSON.stringify({ merged: true, sha: "merged-head" }));
} else process.exit(2);
`,
			{ mode: 0o755 },
		);
		const previous = join(root, "previous.json");
		const next = join(root, "policy.json");
		const policy = {
			mergeBelow: 2,
			lowRiskPaths: ["release.md"],
			mode: "observe",
		};
		writeFileSync(previous, disabled.stdout);
		writeFileSync(next, JSON.stringify(policy));
		const merge = () => {
			const result = cli("merge", id, "42", "squash");
			if (!result.stdout.length) throw Error(result.stderr.toString());
			return { code: result.exitCode, ...JSON.parse(result.stdout.toString()) };
		};
		expect(merge()).toMatchObject({ code: 1, status: "human-review" });
		expect(readFileSync(calls, "utf8")).toBe("");
		expect(cli("risk-policy", "set", previous, next).exitCode).toBe(0);
		expect(
			cli("risk-policy", "set", previous, next).stderr.toString(),
		).toContain("PR risk policy changed");
		expect(api("result.get")).toMatchObject({
			risk: { level: 1, policy, disposition: "auto-merge-eligible" },
		});
		expect(cli("review", id).stdout.toString()).toContain(
			"Level 1 · auto-merge-eligible",
		);

		const pr = {
			number: 42,
			baseRefName: "main",
			baseRefOid: base,
			headRefOid: head,
			isCrossRepository: false,
			isDraft: false,
			state: "OPEN",
			mergeStateStatus: "CLEAN",
			reviewDecision: "",
			autoMergeRequest: null,
			statusCheckRollup: [
				{ __typename: "CheckRun", status: "COMPLETED", conclusion: "SUCCESS" },
			],
			url: "https://github.com/example/project/pull/42",
		};
		const attempt = (
			overrides = {},
			rules = [[]] as object[][],
			changed = {},
		) => {
			writeFileSync(
				github,
				JSON.stringify({ pr: { ...pr, ...overrides }, rules, changed }),
			);
			writeFileSync(calls, "");
			const outcome = merge();
			const ghCalls = readFileSync(calls, "utf8")
				.trim()
				.split("\n")
				.filter(Boolean)
				.map((line) => JSON.parse(line) as string[]);
			return {
				outcome,
				writes: ghCalls.filter((args) => args.includes("PUT")),
			};
		};
		expect(attempt()).toMatchObject({
			outcome: {
				code: 1,
				status: "blocked",
				reason: expect.stringMatching(/structured delivery review/i),
			},
			writes: [],
		});
		const proof = {
			scopePaths: ["release.md"],
			outsideScope: [],
			unverified: [],
		};
		api("objective.finish", {
			body: "Updated notes.",
			html: "<h1>Updated notes</h1>",
			mergeProof: proof,
		});
		expect(attempt()).toMatchObject({
			outcome: {
				code: 1,
				status: "blocked",
				reason: expect.stringMatching(/HTML delivery review/),
			},
			writes: [],
		});
		const reviewFile = join(root, "review.md");
		const htmlFile = join(root, "review.html");
		const proofFile = join(root, "proof.json");
		writeFileSync(reviewFile, "Updated notes.");
		writeFileSync(htmlFile, html);
		writeFileSync(proofFile, JSON.stringify(proof));
		const finished = cli(
			"finish",
			id,
			reviewFile,
			"--html",
			htmlFile,
			"--merge-proof",
			proofFile,
		);
		expect(finished.stderr.toString()).toBe("");
		expect(finished.exitCode).toBe(0);
		expect(api("result.get")).toMatchObject({ mergeProof: proof });
		const observation = attempt();
		expect(observation).toMatchObject({
			outcome: { code: 0, status: "would-merge", risk: { level: 1 } },
			writes: [],
		});
		writeFileSync(previous, JSON.stringify(policy));
		writeFileSync(next, JSON.stringify({ ...policy, mode: "automatic" }));
		expect(cli("risk-policy", "set", previous, next).exitCode).toBe(0);
		for (const [overrides, status] of [
			[{ reviewDecision: "REVIEW_REQUIRED" }, "human-review"],
			[{ baseRefOid: "unknown" }, "human-review"],
			[{ baseRefName: "other" }, "blocked"],
			[{ headRefOid: base }, "blocked"],
			[{ isCrossRepository: true }, "blocked"],
			[{ isDraft: true }, "blocked"],
			[{ statusCheckRollup: [] }, "blocked"],
			[
				{
					statusCheckRollup: [
						{ __typename: "StatusContext", state: "PENDING" },
					],
				},
				"blocked",
			],
		] as const) {
			expect(attempt(overrides)).toMatchObject({
				outcome: { code: 1, status },
				writes: [],
			});
		}
		expect(attempt({}, [[], [{ type: "merge_queue" }]])).toMatchObject({
			outcome: { code: 1, status: "blocked" },
			writes: [],
		});
		expect(
			attempt({}, [
				[
					{
						type: "pull_request",
						parameters: { required_approving_review_count: 1 },
					},
				],
			]),
		).toMatchObject({
			outcome: { code: 1, status: "human-review" },
			writes: [],
		});
		expect(attempt({}, [[]], { baseRefOid: head })).toMatchObject({
			outcome: { code: 1, status: "blocked" },
			writes: [],
		});
		expect(attempt({ state: "MERGED" })).toMatchObject({
			outcome: { code: 0, status: "already-merged" },
			writes: [],
		});
		const unconfirmed = attempt({ loseMergeResponse: true });
		expect(unconfirmed.outcome).toMatchObject({
			code: 1,
			status: "merge-unconfirmed",
		});
		expect(unconfirmed.writes).toHaveLength(1);
		expect(
			cli(
				"merge-outcome",
				id,
				String(unconfirmed.outcome.attempt),
				"reverted",
				"GitHub revert #44",
			).exitCode,
		).toBe(0);
		const eligible = attempt();
		expect(eligible.outcome).toMatchObject({
			code: 0,
			status: "merged",
			sha: "merged-head",
		});
		expect(eligible.writes).toEqual([
			[
				"api",
				"--hostname",
				"github.com",
				"--method",
				"PUT",
				"repos/example/project/pulls/42/merge",
				"-f",
				`sha=${head}`,
				"-f",
				"merge_method=squash",
			],
		]);
		const outcomeArgs = [
			"merge-outcome",
			id,
			String(eligible.outcome.attempt),
			"reworked",
			"Follow-up PR #43",
		];
		expect(cli(...outcomeArgs).exitCode).toBe(0);
		expect(cli(...outcomeArgs).exitCode).toBe(0);
		expect(
			cli(
				"merge-outcome",
				id,
				String(observation.outcome.attempt),
				"reverted",
				"Wrong attempt",
			).exitCode,
		).toBe(1);
		const history = JSON.parse(cli("merge-history", id).stdout.toString());
		expect(
			history.find(
				(row: { number: number }) => row.number === observation.outcome.attempt,
			),
		).toMatchObject({
			pr: 42,
			head,
			status: "would-merge",
			policy: { mode: "observe" },
			outcomes: [],
		});
		expect(history.at(-1)).toMatchObject({
			pr: 42,
			head,
			status: "merged",
			policy: { mode: "automatic" },
			outcomes: [{ outcome: "reworked", evidence: "Follow-up PR #43" }],
		});
		expect(history.at(-1).outcomes).toHaveLength(1);
		api("decision.ask", {
			key: "pending-review",
			text: "Confirm the fixture release.",
			evidence: "Fixture PR is ready.",
		});
		expect(attempt()).toMatchObject({
			outcome: {
				code: 1,
				status: "blocked",
				reason: expect.stringMatching(/decisions/),
			},
			writes: [],
		});
	} finally {
		core.close();
		rmSync(root, { force: true, recursive: true });
	}
});
