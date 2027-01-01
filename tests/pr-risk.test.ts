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
	readRiskPolicy,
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
const policy = { ...defaultRiskPolicy, allowTestsAndRenames: true };
const newTest = "src/work.test.ts";

test("new tests, exact renames and their combination qualify only when enabled", () => {
	repository((root, commit, base) => {
		write(root, newTest, "expect(work()).toBe(true);\n");
		const added = commit();
		git(root, "mv", guide, "docs/Start here.md");
		const renamed = commit();
		for (const [target, head] of [
			[base, added],
			[added, renamed],
			[base, renamed],
		]) {
			expect(
				assessRisk(root, target, head, defaultRiskPolicy).disposition,
			).toBe("human-review");
			const decision = assessRisk(root, target, head, policy);
			expect(decision.disposition).toBe("auto-merge-eligible");
			expect(decision).not.toHaveProperty("level");
		}
		expect(assessRisk(root, base, renamed, policy).reasons).toEqual([
			expect.stringContaining("exact rename"),
			expect.stringContaining("new test"),
		]);
	});
});

test("one excluded change blocks a mixed PR and identifies the path first", () => {
	repository((root, commit, base) => {
		write(root, "a.spec.ts", "expect(1).toBe(1);\n");
		const added = commit();
		for (const path of [
			guide,
			"src/work.ts",
			"src/security.test.ts",
			"data/test.spec.ts",
			"src/protected.test.ts",
			"business/export/example.spec.ts",
		]) {
			git(root, "reset", "--hard", added);
			write(root, path, "other change\n");
			const decision = assessRisk(root, base, commit(), {
				...policy,
				humanReviewPaths: ["src/protected.test.ts", "business/export/"],
			});
			expect(decision.disposition).toBe("human-review");
			expect(decision.reasons[0]).toContain(path);
		}
	});
});

test("target-only changes are excluded from the PR", () => {
	repository((root, commit, base) => {
		write(root, ".github/workflows/check.yml", "name: CI\n");
		const target = commit();
		git(root, "switch", "-qc", "candidate", base);
		write(root, newTest, "expect(work()).toBe(true);\n");
		expect(assessRisk(root, target, commit(), policy).disposition).toBe(
			"auto-merge-eligible",
		);
	});
});

test("a test name never overrides binary content, permissions, symlinks or deletions", () => {
	repository((root, commit, base) => {
		write(root, newTest, "expect(work()).toBe(true);\n");
		const added = commit();
		for (const change of [
			() => write(root, newTest, Buffer.from([0, 17, 35])),
			() => chmodSync(join(root, newTest), 0o755),
			() => {
				rmSync(join(root, newTest));
				symlinkSync("../index.md", join(root, newTest));
			},
		]) {
			git(root, "reset", "--hard", added);
			change();
			expect(assessRisk(root, base, commit(), policy).disposition).toBe(
				"human-review",
			);
		}
		rmSync(join(root, newTest));
		expect(assessRisk(root, added, commit(), policy).disposition).toBe(
			"human-review",
		);
	});
});

test("editing, moving or copying an existing test requires review", () => {
	repository((root, commit) => {
		const content = "expect(work()).toBe(true);\n";
		write(root, newTest, content);
		const added = commit();
		for (const change of [
			() => write(root, newTest, "expect(work()).toBe(false);\n"),
			() => git(root, "mv", newTest, "src/example.test.ts"),
			() => write(root, "src/example.test.ts", content),
		]) {
			git(root, "reset", "--hard", added);
			change();
			expect(assessRisk(root, added, commit(), policy).disposition).toBe(
				"human-review",
			);
		}
	});
});

test("empty, unreadable and incomplete diffs require review", () => {
	repository((root, commit, base) => {
		write(root, newTest, "expect(work()).toBe(true);\n");
		const head = commit();
		for (const target of [head, "0".repeat(40), "main"]) {
			expect(assessRisk(root, target, head, policy).disposition).toBe(
				"human-review",
			);
		}
		write(root, "src/bad\nname.spec.ts", "unexpected path\n");
		expect(assessRisk(root, base, commit(), policy).reasons[0]).toContain(
			"could not be read",
		);
	});
});

test("protected paths block both directions of an exact move", () => {
	repository((root, commit) => {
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
			"business/export/people.txt",
		];
		const protectedPolicy = {
			...policy,
			humanReviewPaths: ["business/export/"],
		};
		for (const path of protectedPaths) write(root, path, `${path}\n`);
		const start = commit();
		for (const [i, path] of protectedPaths.entries())
			git(root, "mv", path, `reference-${i}.txt`);
		const head = commit();
		const diff = readRiskDiff(root, start, head);
		expect(diff).toHaveLength(protectedPaths.length);
		for (const entry of diff)
			expect(entry).toMatchObject({
				kind: "R",
				addedLines: 0,
				removedLines: 0,
			});
		for (const [i, path] of protectedPaths.entries())
			git(root, "mv", `reference-${i}.txt`, path);
		const returned = commit();
		for (const [target, candidate] of [
			[start, head],
			[head, returned],
		]) {
			const decision = assessRisk(root, target, candidate, protectedPolicy);
			expect(decision.disposition).toBe("human-review");
			for (const path of protectedPaths) {
				const reason = decision.reasons.find((reason) => reason.includes(path));
				expect(reason).toBeDefined();
				expect(reason).not.toContain("source rename");
			}
		}
	});
});

test("exact source renames must preserve the directory and extension", () => {
	repository((root, commit) => {
		write(root, "src/module.ts", "export const x = 1;\n");
		const start = commit();
		for (const path of ["src/renamed.ts", "src/renamed.js", "module.ts"]) {
			git(root, "reset", "--hard", start);
			git(root, "mv", "src/module.ts", path);
			expect(assessRisk(root, start, commit(), policy).disposition).toBe(
				path === "src/renamed.ts" ? "auto-merge-eligible" : "human-review",
			);
		}
	});
});

test("saved permissions retain only previously eligible tests and renames", () => {
	const saved = {
		mode: "automatic",
		lowRiskPaths: [guide],
		humanReviewPaths: ["business/"],
		mergeBelow: 3,
		disabledLevels: [],
	};
	for (const [mergeBelow, disabledLevels, allowed] of [
		[null, [], false],
		[2, [], false],
		[3, [], true],
		[4, [2], false],
		[5, [1, 3], true],
	] as const) {
		const migrated = readRiskPolicy({ ...saved, mergeBelow, disabledLevels });
		expect(migrated).toEqual({
			mode: "automatic",
			allowTestsAndRenames: allowed,
			humanReviewPaths: ["business/"],
		});
		expect(readRiskPolicy(migrated)).toEqual(migrated);
	}
	expect(() => readRiskPolicy({ ...saved, disabledLevels: ["2"] })).toThrow();
	expect(() =>
		readRiskPolicy({ ...saved, allowTestsAndRenames: true }),
	).toThrow();
	expect(() => validateRiskPolicy(saved)).toThrow();
});

test("policy writes require explicit rules and exact paths", () => {
	for (const path of ["../README.md", "/README.md", "docs/*.md", "docs//"]) {
		expect(() =>
			validateRiskPolicy({ ...policy, humanReviewPaths: [path] }),
		).toThrow();
	}
	for (const invalid of [
		{ mode: "manual" },
		{ allowTestsAndRenames: 1 },
		{ mergeBelow: 3 },
		{ disabledLevels: [2] },
		{ lowRiskPaths: [guide] },
	]) {
		expect(() => validateRiskPolicy({ ...policy, ...invalid })).toThrow();
	}
	expect(
		validateRiskPolicy({
			...policy,
			humanReviewPaths: ["b/", "a.txt", "a.txt"],
		}),
	).toEqual({ ...policy, humanReviewPaths: ["a.txt", "b/"] });
});
