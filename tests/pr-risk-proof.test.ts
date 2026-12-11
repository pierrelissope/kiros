import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { checkMergeProof, validateMergeProof } from "../src/pr-risk-proof";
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
		write(guide, "Quick start with an example.\n");
		git(root, "switch", "-qc", "candidate");
		const head = commit();
		git(root, "switch", "-q", "main");
		write("docs/Target-only.md", "Already on the target.\n");
		const target = commit();

		expect(checkMergeProof(root, target, head, proof(guide))).toBeNull();
		expect(checkMergeProof(root, base, head, undefined)).toContain("required");
		expect(checkMergeProof(root, base, head, proof(oldTest))).toContain(guide);
		expect(
			checkMergeProof(root, base, head, {
				...proof(guide),
				outsideScope: ["Unrelated copy edit"],
			}),
		).toContain("outside the requested scope");
		expect(
			checkMergeProof(root, base, head, {
				...proof(guide),
				unverified: ["Links"],
			}),
		).toContain("unverified work");
		expect(checkMergeProof(root, "HEAD", head, proof(guide))).toContain(
			"could not be verified",
		);
	});
});

test("new tests pass while edits to existing tests require review", () => {
	repository((root, base, commit, write) => {
		write(newTest, 'expect(greet("Ada")).toBe("hello Ada");\n');
		expect(checkMergeProof(root, base, commit(), proof(newTest))).toBeNull();
		write(oldTest, `if (skip) return;\n${assertion}`);
		expect(
			checkMergeProof(root, base, commit(), proof(oldTest, newTest)),
		).toContain("existing test changed");
		write(oldTest, 'expect(greet("Ada")).toBeDefined();\n');
		expect(
			checkMergeProof(root, base, commit(), proof(oldTest, newTest)),
		).toContain("existing test changed");
		rmSync(join(root, oldTest));
		expect(
			checkMergeProof(root, base, commit(), proof(oldTest, newTest)),
		).toContain("existing test changed");
	});
});

test("a test rename requires review because discovery can change", () => {
	repository((root, base, commit) => {
		git(root, "mv", oldTest, newTest);
		const head = commit();
		expect(
			checkMergeProof(root, base, head, proof(oldTest, newTest)),
		).toContain("existing test changed");
		expect(checkMergeProof(root, base, head, proof(newTest))).toContain(
			oldTest,
		);
		git(root, "mv", newTest, "src/greeting.ts");
		expect(
			checkMergeProof(root, base, commit(), proof(oldTest, "src/greeting.ts")),
		).toContain("outside recognized test paths");
	});
});

test("proof input requires explicit review fields and exact repository paths", () => {
	expect(() => validateMergeProof({ scopePaths: [guide] })).toThrow();
	expect(() => proof("../outside.md")).toThrow();
	expect(() => proof("/docs/readme.md")).toThrow();
	expect(() => proof()).toThrow();
	expect(proof(guide, guide, oldTest).scopePaths).toEqual([guide, oldTest]);
});
