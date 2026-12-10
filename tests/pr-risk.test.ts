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
		write(root, "package.json", '{"private":true}\n');
		const dependencies = commit();
		const policy = { ...docsPolicy, mergeBelow: 5 as const };
		const allowed = assessRisk(root, base, dependencies, policy);
		expect(allowed).toMatchObject({
			level: 4,
			disposition: "auto-merge-eligible",
		});
		expect(allowed.reasons.join("\n")).toContain("package.json");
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
	expect(
		validateRiskPolicy({
			mergeBelow: null,
			lowRiskPaths: ["b.md", "a.txt", "a.txt"],
		}),
	).toEqual({ mergeBelow: null, lowRiskPaths: ["a.txt", "b.md"] });
});
