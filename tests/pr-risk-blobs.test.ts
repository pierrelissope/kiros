import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assessRisk, defaultRiskPolicy } from "../src/pr-risk";
import { git } from "../src/project";

function fixture(
	run: (
		root: string,
		commit: (files: Record<string, string | Buffer>) => string,
	) => void,
) {
	const root = mkdtempSync(join(tmpdir(), "kiros-blobs-"));
	try {
		git(root, "init", "-qb", "main");
		git(root, "config", "user.email", "kiros@localhost");
		git(root, "config", "user.name", "Kiros");
		run(root, (files) => {
			for (const [path, text] of Object.entries(files))
				writeFileSync(join(root, path), text);
			git(root, "add", "--", ...Object.keys(files));
			git(root, "commit", "-qm", "fixture");
			return git(root, "rev-parse", "HEAD").trim();
		});
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

test("large diffs read only eligible module bodies in a bounded number of Git processes", () => {
	fixture((root, commit) => {
		const files = (n: number) =>
			Object.fromEntries(
				Array.from({ length: 300 }, (_, i) => [
					`mod${i}.ts`,
					`const x = ${n} + ${i};\n`,
				]),
			);
		const base = commit({
			...files(0),
			"big.ts": "small",
			"skip.test.ts": "old",
			"auth.ts": "protected",
			"plain.txt": "old",
		});
		const head = commit({
			...files(1),
			"big.ts": "x".repeat(256 * 1024 + 1),
			"skip.test.ts": "new",
			"auth.ts": "sensitive",
			"plain.txt": "new",
		});
		const result = tracedRisk(root, base, head);
		expect(result.level).toBe(5);
		expect(result.reasons).toHaveLength(304);
		expect(result.reasons[1]).toBe(
			"Level 4: big.ts (module declarations could not be compared).",
		);
		expect(
			result.reasons.filter((r) => r.startsWith("Level 3: mod")),
		).toHaveLength(300);
		const reads = readFileSync(join(root, "reads"), "utf8").trim().split("\n");
		expect(reads).toHaveLength(601);
		for (const path of ["big.ts", "skip.test.ts", "auth.ts", "plain.txt"]) {
			expect(reads).not.toContain(
				git(root, "rev-parse", `${head}:${path}`).trim(),
			);
		}
		expect(reads).toContain(git(root, "rev-parse", `${base}:big.ts`).trim());
		expect(
			readFileSync(join(root, "calls"), "utf8").trim().split("\n").length,
		).toBeLessThan(40);
	});
}, 15000);

function tracedRisk(root: string, base: string, head: string, fault = "") {
	writeFileSync(
		join(root, "git"),
		`#!/bin/sh
echo "$@" >> calls
case "$3" in
 --batch)
   if [ "$FAULT" = truncated ]; then
     "$REAL_GIT" "$@" | head -c 60
     exit 0
   fi
   tee -a reads | "$REAL_GIT" "$@" || exit 1
   case "$FAULT" in
     trailing) echo extra ;;
     error) exit 1 ;;
   esac
   exit 0 ;;
 --batch-check)
   if [ "$FAULT" = wrong ]; then echo "bad blob 0"; exit 0; fi ;;
 blob) echo "$4" >> reads ;;
esac
exec "$REAL_GIT" "$@"
`,
		{ mode: 0o755 },
	);
	const realGit = Bun.which("git");
	if (!realGit) throw Error("Git is required.");
	const run = Bun.spawnSync(
		[
			process.execPath,
			"-e",
			`import {assessRisk,defaultRiskPolicy} from "${import.meta.resolve("../src/pr-risk")}";console.log(JSON.stringify(assessRisk(process.cwd(),"${base}","${head}",defaultRiskPolicy)))`,
		],
		{
			cwd: root,
			env: {
				...process.env,
				PATH: `${root}:${process.env.PATH}`,
				REAL_GIT: realGit,
				FAULT: fault,
			},
		},
	);
	if (!run.success) throw Error(run.stderr.toString());
	return JSON.parse(run.stdout.toString()) as ReturnType<typeof assessRisk>;
}

test("module comparison preserves byte boundaries, reason order and fallback on malformed Git replies", () => {
	fixture((root, commit) => {
		const base = commit({
			"a.ts": "",
			"b.test.ts": "old",
			"c.ts": "export const café = 1;\r\n",
			"d.ts": "const value = 0;",
		});
		const head = commit({
			"a.ts": "import 'café'",
			"b.test.ts": "new",
			"c.ts": "export const café = 2;\r\n",
			"d.ts": "const value = 1;\u0001",
		});
		const expected: ReturnType<typeof assessRisk> = {
			level: 4,
			policy: defaultRiskPolicy,
			disposition: "human-review",
			reasons: [
				"Level 4: a.ts (new import target).",
				"Level 2: b.test.ts (test change).",
				"Level 4: c.ts (export declaration changed).",
				"Level 4: d.ts (module declarations could not be compared).",
			],
		};
		expect(assessRisk(root, base, head, defaultRiskPolicy)).toEqual(expected);
		for (const fault of ["wrong", "truncated", "trailing", "error"]) {
			writeFileSync(join(root, "calls"), "");
			expect(tracedRisk(root, base, head, fault)).toEqual(expected);
			const calls = readFileSync(join(root, "calls"), "utf8");
			expect(calls).toContain("cat-file --batch");
			expect(calls).toContain("cat-file blob");
		}
		const invalid = commit({ "a.ts": Buffer.from([0xff]) });
		expect(assessRisk(root, head, invalid, defaultRiskPolicy)).toMatchObject({
			level: null,
			disposition: "human-review",
		});
	});
});

test("modules at the size limit span multiple content batches without falling back", () => {
	fixture((root, commit) => {
		const files = (n: number) =>
			Object.fromEntries(
				Array.from({ length: 18 }, (_, i) => [
					`source${i}.ts`,
					`export const x = ${n} + ${i};\n`.padEnd(256 * 1024, " "),
				]),
			);
		const result = tracedRisk(root, commit(files(0)), commit(files(1)));
		expect(result.level).toBe(4);
		expect(
			result.reasons.filter((reason) =>
				reason.endsWith("(export declaration changed)."),
			),
		).toHaveLength(18);
		const calls = readFileSync(join(root, "calls"), "utf8");
		expect(calls).not.toContain("cat-file blob");
		expect(calls.match(/cat-file --batch$/gm)?.length).toBeGreaterThan(1);
	});
}, 15000);
