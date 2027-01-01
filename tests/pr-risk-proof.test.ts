import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { assessRisk, defaultRiskPolicy } from "../src/pr-risk";
import { type MergeProof, validateMergeProof } from "../src/pr-risk-proof";
import { git } from "../src/project";

const guide = "docs/Quick Start.md";
const oldTest = "src/message.test.ts";
const newTest = "src/greeting.test.ts";
const assertion = "expect(greet()).toBe('hello');\n";

function repository(
	run: (
		root: string,
		base: string,
		commit: () => string,
		write: (path: string, content: string) => void,
	) => void,
) {
	const root = mkdtempSync(join(tmpdir(), "kiros-merge-proof-"));
	try {
		git(root, "init", "-qb", "main");
		git(root, "config", "user.email", "test@localhost");
		git(root, "config", "user.name", "Kiros Test");
		const write = (path: string, content: string) => {
			mkdirSync(dirname(join(root, path)), { recursive: true });
			writeFileSync(join(root, path), content);
		};
		const commit = () => {
			git(root, "add", "-A");
			git(root, "commit", "-qm", "test fixture");
			return git(root, "rev-parse", "HEAD").trim();
		};
		write(guide, "Quick start.\n");
		write(oldTest, assertion);
		run(root, commit(), commit, write);
	} finally {
		rmSync(root, { force: true, recursive: true });
	}
}

function proof(...scopePaths: string[]) {
	return validateMergeProof({ scopePaths, outsideScope: [], unverified: [] });
}

test("the delivery review must declare every actual changed path and no exceptions", () => {
	repository((root, base, commit, write) => {
		git(root, "mv", guide, "guide.md");
		write(newTest, "expect(greet()).toBe('hi');\n");
		const head = commit();
		const assess = (proof: MergeProof) =>
			assessRisk(
				root,
				base,
				head,
				{ ...defaultRiskPolicy, allowTestsAndRenames: true },
				proof,
			);
		const complete = proof(guide, "guide.md", newTest);
		expect(assess(complete).disposition).toBe("auto-merge-eligible");
		for (const [partial, reason] of [
			[proof(guide, "guide.md"), newTest],
			[proof("guide.md", newTest), guide],
			[
				{ ...complete, outsideScope: ["Unrelated edit"] },
				"outside the requested scope",
			],
			[{ ...complete, unverified: ["Links"] }, "unverified work"],
		] satisfies [MergeProof, string][]) {
			expect(assess(partial)).toMatchObject({
				disposition: "human-review",
				reasons: [expect.stringContaining(reason)],
			});
		}
	});
});

test("proof input requires explicit review fields and exact repository paths", () => {
	expect(() => validateMergeProof({ scopePaths: [guide] })).toThrow();
	expect(() => proof("../outside.md")).toThrow();
	expect(() => proof("/docs/readme.md")).toThrow();
	expect(() => proof()).toThrow();
	expect(proof(guide, guide, oldTest).scopePaths).toEqual([guide, oldTest]);
});
