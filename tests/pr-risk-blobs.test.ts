import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assessRisk, defaultRiskPolicy } from "../src/pr-risk";
import { git } from "../src/project";

test("large source diffs require review without separate Git blob reads", () => {
	const root = mkdtempSync(join(tmpdir(), "kiros-blobs-"));
	const previous = process.env.GIT_TRACE;
	try {
		git(root, "init", "-qb", "main");
		git(root, "config", "user.email", "kiros@localhost");
		git(root, "config", "user.name", "Kiros");
		const commit = (n: number) => {
			for (let i = 0; i < 300; i++)
				writeFileSync(join(root, `mod${i}.ts`), `const x = ${n} + ${i};\n`);
			git(root, "add", "-A");
			git(root, "commit", "-qm", "test: update modules");
			return git(root, "rev-parse", "HEAD").trim();
		};
		const base = commit(0),
			head = commit(1);
		const trace = join(root, "trace");
		process.env.GIT_TRACE = trace;
		const result = assessRisk(root, base, head, {
			...defaultRiskPolicy,
			allowTestsAndRenames: true,
		});
		expect(result.disposition).toBe("human-review");
		expect(result.reasons).toHaveLength(300);
		const calls = readFileSync(trace, "utf8");
		expect(calls).toContain("git diff");
		expect(calls).not.toContain("cat-file");
	} finally {
		if (previous === undefined) delete process.env.GIT_TRACE;
		else process.env.GIT_TRACE = previous;
		rmSync(root, { recursive: true, force: true });
	}
}, 15000);
