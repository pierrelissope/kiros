import { expect, test } from "bun:test";
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
	assessRisk,
	defaultRiskPolicy,
	readRiskDiff,
	validateRiskPolicy,
} from "../src/pr-risk";
import { git } from "../src/project";

function repository(
	run: (root: string, commit: () => string, base: string) => void,
) {
	const root = mkdtempSync(join(tmpdir(), "kiros-pr-risk-"));
	try {
		git(root, "init", "-qb", "main");
		git(root, "config", "user.email", "kiros@localhost");
		git(root, "config", "user.name", "Kiros");
		const commit = () => {
			git(root, "add", "-A");
			git(root, "commit", "-qm", "test fixture");
			return git(root, "rev-parse", "HEAD").trim();
		};
		write(root, "docs/Guide with spaces.md", "Start here.\n");
		run(root, commit, commit());
	} finally {
		rmSync(root, { force: true, recursive: true });
	}
}

function write(root: string, path: string, content: string | Buffer) {
	const file = join(root, path);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, content);
}

const guide = "docs/Guide with spaces.md";
const docsPolicy = validateRiskPolicy({ mergeBelow: 2, lowRiskPaths: [guide] });

test("the project allowlist and strict threshold control low-risk eligibility", () => {
	repository((root, commit, base) => {
		write(root, guide, "Start here and follow the guide.\n");
		const head = commit();
		expect(assessRisk(root, base, head, docsPolicy)).toMatchObject({
			level: 1,
			policy: docsPolicy,
			disposition: "auto-merge-eligible",
		});
		expect(assessRisk(root, base, head, defaultRiskPolicy)).toMatchObject({
			level: 3,
			disposition: "human-review",
		});
		write(root, "tests/work.test.ts", "test('example', () => {});\n");
		const mixedHead = commit();
		expect(assessRisk(root, base, mixedHead, docsPolicy)).toMatchObject({
			level: 2,
			disposition: "human-review",
		});
	});
});

test("the PR diff includes candidate changes since the merge base and omits target-only changes", () => {
	repository((root, commit, base) => {
		write(root, ".github/workflows/check.yml", "name: CI\n");
		const target = commit();
		git(root, "switch", "-qc", "candidate", base);
		write(root, guide, "Candidate documentation only.\n");
		const head = commit();
		expect(assessRisk(root, target, head, docsPolicy)).toMatchObject({
			level: 1,
			disposition: "auto-merge-eligible",
		});
	});
});

test("the highest floor wins and reasons identify the changes it came from", () => {
	repository((root, commit, base) => {
		write(root, guide, "Candidate documentation.\n");
		write(root, "data/schema.json", "{}\n");
		const schema = commit();
		const policy = { ...docsPolicy, mergeBelow: 5 as const };
		const allowed = assessRisk(root, base, schema, policy);
		expect(allowed).toMatchObject({
			level: 4,
			disposition: "auto-merge-eligible",
		});
		expect(allowed.reasons.join("\n")).toContain("data/schema.json");
		write(root, ".kiros/factory.json", "{}\n");
		const policyChange = assessRisk(root, base, commit(), policy);
		expect(policyChange).toMatchObject({
			level: 5,
			disposition: "human-review",
		});
		expect(policyChange.reasons.join("\n")).toContain(".kiros/factory.json");
		expect(policyChange.reasons.join("\n")).toContain(guide);
	});
});

test("the allowlist cannot override binary content, permissions, symlinks or deletions", () => {
	repository((root, commit, base) => {
		const policy = { ...docsPolicy, mergeBelow: 5 as const };
		const cases = [
			() => write(root, guide, Buffer.from([0, 0x11, 0x23])),
			() => chmodSync(join(root, guide), 0o755),
			() => {
				rmSync(join(root, guide));
				symlinkSync("../index.md", join(root, guide));
			},
			() => rmSync(join(root, guide)),
		];
		for (const change of cases) {
			git(root, "reset", "--hard", base);
			change();
			expect(assessRisk(root, base, commit(), policy)).toMatchObject({
				level: 5,
				disposition: "human-review",
			});
		}
	});
});

test("oversized static changes and unknown diffs require review under the level-one policy", () => {
	repository((root, commit, base) => {
		write(root, guide, "Line of content.\n".repeat(101));
		const head = commit();
		expect(assessRisk(root, base, head, docsPolicy)).toMatchObject({
			level: 3,
			disposition: "human-review",
		});
		for (const target of [head, "0".repeat(40), "main"]) {
			expect(assessRisk(root, target, head, docsPolicy)).toMatchObject({
				level: null,
				disposition: "human-review",
			});
		}
	});
});

test("mandatory review paths win at the highest threshold, including both paths of an exact move", () => {
	repository((root, commit, base) => {
		const protectedPaths = [
			"src/session.ts",
			"src/privacy/routes.ts",
			"payment/refunds.ts",
			"db/migrations/next.ts",
			"package.json",
			".github/workflows/test.yml",
			"src/security/headers.ts",
			"packages/tool/AGENTS.md",
			"skills/build/SKILL.md",
			"src/pr-risk.ts",
			"business/export/people.ts",
		];
		const policy = validateRiskPolicy({
			mergeBelow: 5,
			lowRiskPaths: [],
			mode: "automatic",
			humanReviewPaths: ["business/export/"],
		});
		for (const path of protectedPaths) {
			git(root, "reset", "--hard", base);
			write(root, path, "before\n");
			const start = commit();
			git(root, "mv", path, "reference.txt");
			const head = commit();
			expect(readRiskDiff(root, start, head)).toMatchObject([
				{
					kind: "R",
					previousPath: path,
					path: "reference.txt",
					addedLines: 0,
					removedLines: 0,
				},
			]);
			const decision = assessRisk(root, start, head, policy);
			expect(decision).toMatchObject({ level: 5, disposition: "human-review" });
			expect(decision.reasons.join("\n")).toContain(path);
		}
		write(root, "business/exporting/guide.md", "separate directory\n");
		const after = commit();
		expect(
			assessRisk(root, git(root, "rev-parse", "HEAD^").trim(), after, policy)
				.level,
		).toBe(3);
	});
});

test("exact moves and copies carry unchanged line counts without hiding new logic", () => {
	repository((root, commit) => {
		const program = "const records = [];\n".repeat(150);
		write(root, "src/old.ts", program);
		const base = commit();
		git(root, "mv", "src/old.ts", "src/renamed.ts");
		const renamed = commit();
		expect(assessRisk(root, base, renamed, docsPolicy)).toMatchObject({
			level: 2,
			reasons: [
				expect.stringContaining("exact rename with unchanged contents"),
			],
		});
		write(root, "src/copied.ts", program);
		const copied = commit();
		expect(readRiskDiff(root, renamed, copied)).toMatchObject([
			{
				kind: "C",
				previousPath: "src/renamed.ts",
				path: "src/copied.ts",
				removedLines: 0,
				addedLines: 0,
			},
		]);
		expect(assessRisk(root, renamed, copied, docsPolicy)).toMatchObject({
			level: 4,
			reasons: [expect.stringContaining("exact copy with unchanged contents")],
		});
		write(root, "src/renamed.ts", `${program}\nimport 'dependency';\n`);
		expect(assessRisk(root, renamed, commit(), docsPolicy)).toMatchObject({
			level: 4,
			reasons: expect.arrayContaining([
				expect.stringContaining("new import target"),
			]),
		});
	});
});

test("a public declaration or new source module raises the level independently of size", () => {
	repository((root, commit, base) => {
		write(root, "src/module.ts", "export const work = () => true;\n");
		const module = commit();
		expect(assessRisk(root, base, module, docsPolicy)).toMatchObject({
			level: 4,
			reasons: [expect.stringContaining("new source module")],
		});
		write(root, "src/module.ts", "export const answer = () => true;\n");
		expect(assessRisk(root, module, commit(), docsPolicy)).toMatchObject({
			level: 4,
			reasons: [expect.stringContaining("export declaration changed")],
		});
		write(
			root,
			"src/module.ts",
			"export type Receipt = {\n  amount: string;\n};\n",
		);
		const contract = commit();
		write(
			root,
			"src/module.ts",
			"export type Receipt = {\n  amount: number;\n};\n",
		);
		const changed = commit();
		expect(assessRisk(root, contract, changed, docsPolicy)).toMatchObject({
			level: 4,
			reasons: [expect.stringContaining("exported source changed")],
		});
		mkdirSync(join(root, "src", "receipts"));
		git(root, "mv", "src/module.ts", "src/receipts/module.ts");
		expect(assessRisk(root, changed, commit(), docsPolicy)).toMatchObject({
			level: 4,
			reasons: [expect.stringContaining("different module context")],
		});
	});
});

test("moved lines do not count as text edits for an allowlisted document", () => {
	repository((root, commit) => {
		const lines = Array.from({ length: 180 }, (_, index) => `Line ${index}\n`);
		write(root, guide, lines.join(""));
		const before = commit();
		write(root, guide, [...lines].reverse().join(""));
		expect(assessRisk(root, before, commit(), docsPolicy)).toMatchObject({
			level: 1,
			disposition: "auto-merge-eligible",
		});
	});
});

test("an explicitly disabled level cannot qualify for either observation or automation", () => {
	repository((root, commit, base) => {
		const policy = validateRiskPolicy({
			...docsPolicy,
			mergeBelow: 5,
			mode: "automatic",
			disabledLevels: [2, 1],
		});
		write(root, guide, "Revised release notes.\n");
		const risk = assessRisk(root, base, commit(), policy);
		expect(risk).toMatchObject({ level: 1, disposition: "human-review" });
		expect(risk.reasons.join("\n")).toContain(
			"disables automatic merge for level 1",
		);
	});
});

test("policy validation rejects implicit scopes and sorts exact paths", () => {
	for (const lowRiskPaths of [
		["../README.md"],
		["/README.md"],
		["docs/*.md"],
		["src/main.ts"],
	]) {
		expect(() => validateRiskPolicy({ mergeBelow: 2, lowRiskPaths })).toThrow();
	}
	expect(() =>
		validateRiskPolicy({ mergeBelow: 6, lowRiskPaths: [] }),
	).toThrow();
	expect(() =>
		validateRiskPolicy({ ...defaultRiskPolicy, humanReviewPaths: ["docs/*"] }),
	).toThrow();
	expect(() =>
		validateRiskPolicy({ ...defaultRiskPolicy, mode: "manual" }),
	).toThrow();
	expect(() =>
		validateRiskPolicy({ ...defaultRiskPolicy, disabledLevels: [0] }),
	).toThrow();
	expect(
		validateRiskPolicy({
			mergeBelow: null,
			lowRiskPaths: ["b.md", "a.txt", "a.txt"],
		}),
	).toEqual({ ...defaultRiskPolicy, lowRiskPaths: ["a.txt", "b.md"] });
});
