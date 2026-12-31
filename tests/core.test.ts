import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Kiros } from "../src/core";
import { git } from "../src/project";
import { markdown, type Review } from "../src/review";

function fixture() {
	const root = mkdtempSync(join(tmpdir(), "kiros-test-"));
	git(root, "init", "-q", "-b", "main");
	git(root, "config", "user.email", "kiros@localhost");
	git(root, "config", "user.name", "Kiros");
	writeFileSync(join(root, "value"), "before\n");
	git(root, "add", "value");
	git(root, "commit", "-qm", "fixture");
	return root;
}

test("new checkouts isolate clone and objective while a legacy checkout resumes in place", () => {
	const root = fixture();
	const clone = fixture();
	git(root, "clone", "-q", "--local", root, join(clone, "same-history"));
	const cloneRoot = join(clone, "same-history");
	const core = new Kiros(root);
	const other = new Kiros(cloneRoot);
	for (const client of [core, other])
		client.call({
			method: "project.configure",
			params: { practices: { checks: [], instructions: "" }, storage: "local" },
		});
	const start = (client: Kiros, id: string) => {
		client.call({ method: "objective.add", params: { id, intent: "Inspect" } });
		return (
			client.call({ method: "objective.start", params: { id } }) as {
				workspace: string;
			}
		).workspace;
	};
	try {
		const legacy = join(
			root,
			".git",
			"kiros-core",
			"work",
			Buffer.from("legacy").toString("hex"),
		);
		git(root, "worktree", "add", "--detach", legacy, "HEAD");
		const resumed = start(core, "legacy");
		expect(git(resumed, "rev-parse", "--show-toplevel")).toBe(
			git(legacy, "rev-parse", "--show-toplevel"),
		);
		writeFileSync(join(legacy, "value"), "uncommitted legacy work");
		expect(start(core, "legacy")).toBe(resumed);
		expect(readFileSync(join(resumed, "value"), "utf8")).toBe(
			"uncommitted legacy work",
		);

		const first = start(core, "same-id");
		const second = start(core, "another-id");
		const sibling = start(other, "same-id");
		for (const path of [first, second, sibling])
			expect(path.split("/")).not.toContain(".git");
		expect(new Set([first, second, sibling]).size).toBe(3);
		writeFileSync(join(first, "value"), "only in first");
		expect(start(core, "same-id")).toBe(first);
		for (const path of [root, second, sibling])
			expect(readFileSync(join(path, "value"), "utf8")).toBe("before\n");
		git(root, "worktree", "remove", second);
		expect(git(root, "worktree", "list", "--porcelain")).not.toContain(second);
	} finally {
		core.close();
		other.close();
		rmSync(root, { recursive: true, force: true });
		rmSync(clone, { recursive: true, force: true });
	}
});

test("project memory follows the objective checkout across clients and setup retries", () => {
	const root = fixture();
	const core = new Kiros(root);
	const api = (method: string, params = {}) => core.call({ method, params });
	const index = ".kiros/README.md";
	const practices = { delivery: "report", checks: [], instructions: "" };
	try {
		expect(api("project.configure", { practices })).toMatchObject({
			memory: index,
		});
		api("objective.add", { id: "legacy", intent: "Inspect exports" });
		expect(api("objective.start", { id: "legacy" })).toMatchObject({
			memory: null,
		});

		const guide = "[Run the tests](testing.md)\n";
		writeFileSync(join(root, index), guide);
		writeFileSync(join(root, ".kiros/testing.md"), "Use the local fixture.\n");
		api("project.configure", { practices });
		expect(readFileSync(join(root, index), "utf8")).toBe(guide);
		git(root, "add", ".kiros");
		git(root, "commit", "-qm", "Document the environment");
		api("objective.add", { id: "review", intent: "Review exports" });
		const started = api("objective.start", { id: "review" }) as {
			workspace: string;
			memory: string;
		};
		expect(started.memory).toBe(index);

		git(root, "rm", "-q", index);
		git(root, "commit", "-qm", "Retire the index");
		const resumed = new Kiros(started.workspace);
		try {
			expect(
				resumed.call({ method: "objective.get", params: { id: "review" } }),
			).toMatchObject({ memory: index });
			expect(readFileSync(join(started.workspace, index), "utf8")).toBe(guide);
			expect(
				readFileSync(join(started.workspace, ".kiros/testing.md"), "utf8"),
			).toBe("Use the local fixture.\n");
			expect(api("objective.get", { id: "legacy" })).toMatchObject({
				memory: null,
			});
		} finally {
			resumed.close();
		}
	} finally {
		core.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("a second client recovers the queue, verifies the exact commit and exports a replayable patch", () => {
	const root = fixture();
	const core = new Kiros(root);
	const api = (method: string, params = {}) => core.call({ method, params });
	try {
		const practices = {
			delivery: "patch",
			checks: ['test "$(cat value)" = after'],
			instructions: "Use our playbook.",
		};
		api("project.configure", { practices });
		expect(() =>
			api("project.configure", { practices: { ...practices, checks: [] } }),
		).toThrow("Settings changed");
		writeFileSync(join(root, "value"), "my uncommitted edit");
		const params = { id: "feature", intent: "Fix export" };
		api("objective.add", params);
		api("objective.add", params);
		expect(() =>
			api("objective.add", { ...params, intent: "different" }),
		).toThrow("different request");
		const second = new Kiros(root);
		try {
			expect(second.call({ method: "objective.list" })).toHaveLength(1);
		} finally {
			second.close();
		}
		const { workspace } = api("objective.start", { id: "feature" }) as {
			workspace: string;
		};
		expect(readFileSync(join(workspace, "value"), "utf8")).toBe("before\n");
		expect(api("objective.start", { id: "feature" })).toMatchObject({
			workspace,
		});
		api("objective.finish", { id: "feature", body: "Baseline inspection" });
		expect(api("result.get", { id: "feature" })).toMatchObject({
			checks: [{ passed: false }],
		});
		writeFileSync(join(workspace, "value"), "after\n");
		expect(() =>
			api("objective.finish", { id: "feature", body: "why" }),
		).toThrow("Commit");
		git(workspace, "commit", "-qam", "Fix");
		api("objective.finish", { id: "feature", body: "Why and how" });
		const result = api("result.get", { id: "feature" }) as Review;
		expect(result.stale).toBe(false);
		expect(result.checks[0].passed).toBe(true);
		expect(markdown(result)).toContain(result.head);
		expect(readFileSync(join(root, "value"), "utf8")).toBe(
			"my uncommitted edit",
		);
		expect(api("result.get", { id: "feature", number: 1 })).toMatchObject({
			stale: true,
		});
		const clean = join(root, ".git", "replay");
		git(root, "worktree", "add", "--detach", clean, result.base);
		writeFileSync(join(root, "change.patch"), result.patch);
		git(clean, "apply", join(root, "change.patch"));
		expect(readFileSync(join(clean, "value"), "utf8")).toBe("after\n");
		api("objective.note", {
			id: "feature",
			kind: "friction",
			notify: false,
			text: "Missing fixture",
		});
		expect(api("improvement.list")).toMatchObject([
			{ text: "Missing fixture", occurrences: 1 },
		]);
		expect(
			api("objective.add", {
				intent: "Add fixture",
				source: "feature",
				delivery: "report",
			}),
		).toMatchObject({ source: "feature" });
	} finally {
		core.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("project setup stays in the repository and API retries preserve the requested work", () => {
	const root = fixture();
	const outside = mkdtempSync(join(tmpdir(), "kiros-outside-"));
	const core = new Kiros(root);
	const api = (method: string, params = {}) => core.call({ method, params });
	try {
		symlinkSync(outside, join(root, ".kiros"));
		const practices = { delivery: "pr", checks: [], instructions: "Review" };
		expect(() => api("project.configure", { practices })).toThrow(
			"inside the repository",
		);
		rmSync(join(root, ".kiros"));
		api("project.configure", { practices });
		const params = { id: "export", intent: "Fix export" };
		api("objective.add", params);
		api("project.configure", {
			practices: { ...practices, delivery: "report" },
			previous: { instructions: "Review", checks: [], delivery: "pr" },
		});
		expect(api("objective.add", params)).toMatchObject({
			requestedDeliverables: [],
			deliverables: [],
		});
		api("objective.add", { ...params, id: "Export" });
		const lower = api("objective.start", { id: "export" }) as {
			workspace: string;
		};
		const upper = api("objective.start", { id: "Export" }) as {
			workspace: string;
		};
		expect(lower.workspace).not.toBe(upper.workspace);
		writeFileSync(join(upper.workspace, "value"), Buffer.from([0xe9, 0x0a]));
		git(upper.workspace, "commit", "-qam", "legacy encoding");
		const result = api("objective.finish", {
			id: "Export",
			body: "Review",
		}) as Review;
		expect(result.patchEncoding).toBe("base64");
		writeFileSync(
			join(root, "change.patch"),
			Buffer.from(result.patch, result.patchEncoding),
		);
		git(lower.workspace, "apply", join(root, "change.patch"));
		expect(readFileSync(join(lower.workspace, "value"))).toEqual(
			Buffer.from([0xe9, 0x0a]),
		);
	} finally {
		core.close();
		rmSync(root, { recursive: true, force: true });
		rmSync(outside, { recursive: true, force: true });
	}
});

test("local memory stays outside Git and follows each objective into verification", () => {
	const root = fixture();
	const core = new Kiros(root);
	const api = (method: string, params = {}) => core.call({ method, params });
	const guide = ".kiros/guides/check";
	const practices = {
		delivery: "report",
		checks: [`test "$(cat ${guide})" = first`],
		instructions: "",
	};
	const start = (id: string) => {
		api("objective.add", { id, intent: "Inspect" });
		return api("objective.start", { id }) as {
			workspace: string;
			memory: string;
		};
	};
	try {
		api("project.configure", { practices, storage: "local" });
		mkdirSync(join(root, ".kiros/guides"));
		writeFileSync(join(root, guide), "first");
		git(root, "add", "-A");
		expect(git(root, "status", "--porcelain")).toBe("");
		const first = start("first");
		expect(first.memory).toBe(".kiros/README.md");
		expect(readFileSync(join(first.workspace, guide), "utf8")).toBe("first");
		writeFileSync(join(root, guide), "second");
		expect(readFileSync(join(start("second").workspace, guide), "utf8")).toBe(
			"second",
		);
		writeFileSync(join(first.workspace, guide), "work in progress");
		api("project.configure", { practices, storage: "git" });
		api("objective.start", { id: "first" });
		expect(readFileSync(join(first.workspace, guide), "utf8")).toBe(
			"work in progress",
		);
		git(first.workspace, "add", "-A");
		expect(git(first.workspace, "status", "--porcelain")).toBe("");
		api("objective.finish", { id: "first", body: "Checked the local guide" });
		expect(api("result.get", { id: "first" })).toMatchObject({
			patch: "",
			checks: [{ passed: true }],
		});
		git(first.workspace, "add", "-f", guide);
		git(first.workspace, "commit", "-qm", "Forced local guide into history");
		expect(() =>
			api("objective.finish", { id: "first", body: "Review" }),
		).toThrow("local .kiros");
	} finally {
		core.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("storage changes preserve ignore rules and require an untracked directory", () => {
	const root = fixture();
	const core = new Kiros(root);
	const practices = { delivery: "report", checks: [], instructions: "" };
	const configure = (storage?: string) =>
		core.call({ method: "project.configure", params: { practices, storage } });
	try {
		configure();
		const rules = join(root, ".kiros/.gitignore");
		writeFileSync(rules, "scratch\n");
		git(root, "add", ".kiros");
		expect(() => configure("local")).toThrow("Git tracks");
		git(root, "commit", "-qm", "Share config");
		git(root, "rm", "-r", "--cached", "--", ".kiros");
		expect(() => configure("local")).toThrow("Git tracks");
		git(root, "commit", "-qm", "Stop tracking config");
		configure("local");
		expect(configure()).toMatchObject({ storage: "local" });
		symlinkSync("../value", join(root, ".kiros/link"));
		core.call({
			method: "objective.add",
			params: { id: "retry", intent: "Inspect" },
		});
		expect(() =>
			core.call({ method: "objective.start", params: { id: "retry" } }),
		).toThrow("regular files");
		rmSync(join(root, ".kiros/link"));
		expect(
			core.call({ method: "objective.start", params: { id: "retry" } }),
		).toMatchObject({ memory: ".kiros/README.md" });
		expect(configure("git")).toMatchObject({ storage: "git" });
		expect(readFileSync(rules, "utf8")).toBe("scratch\n");
		expect(git(root, "status", "--porcelain")).toContain(".kiros/");
	} finally {
		core.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("the plan can revise proposed outputs while preserving requested ones and versioned results", () => {
	const root = fixture();
	const core = new Kiros(root);
	const api = (method: string, params = {}) => core.call({ method, params });
	const p = { id: "changes" };
	try {
		api("project.configure", { practices: { instructions: "", checks: [] } });
		api("objective.add", {
			...p,
			intent: "Measure latency and deliver a report",
		});
		api("objective.start", p);
		const plan = {
			...p,
			playbook: "measure",
			steps: [{ id: "measure", title: "Time exports" }],
		};
		api("objective.plan", {
			...plan,
			requestedDeliverables: ["report"],
			deliverables: ["pr", "report"],
		});
		expect(() =>
			api("objective.plan", { ...p, revision: 1, requestedDeliverables: [] }),
		).toThrow("report");
		expect(() =>
			api("objective.plan", { ...p, revision: 1, deliverables: ["artifact"] }),
		).toThrow("report");
		api("objective.plan", {
			...p,
			revision: 1,
			deliverables: ["report", "artifact"],
		});
		api("step.start", { ...p, step: "measure" });
		api("step.done", {
			...p,
			step: "measure",
			evidence: "Measured the baseline",
		});
		const report = { kind: "report", title: "Latency", body: "p50 = 3 ms" };
		const items = [
			report,
			{ kind: "artifact", title: "Dataset", body: "1,2,3" },
		];
		const saved = api("objective.finish", {
			...p,
			body: "Measurement review",
			deliverables: items,
		}) as Review;
		expect(() => api("result.publish", p)).toThrow("no PR deliverable");
		api("objective.finish", {
			...p,
			body: "Revised review",
			deliverables: [report, { kind: "artifact", body: "2,3" }],
		});
		expect(api("result.get", { ...p, number: saved.number })).toMatchObject({
			deliverables: items,
		});
	} finally {
		core.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("opening an older database preserves fixed requests, flexible requests and saved reviews", () => {
	const root = fixture();
	let core = new Kiros(root);
	const api = (method: string, params = {}) => core.call({ method, params });
	try {
		api("project.configure", { practices: { instructions: "", checks: [] } });
		api("objective.add", {
			id: "old",
			intent: "Investigate",
			delivery: "report",
		});
		api("objective.start", { id: "old" });
		api("objective.finish", { id: "old", body: "Original report" });
		api("objective.add", { id: "open", intent: "Investigate" });
		const dbFile = join(core.state, "core.sqlite3");
		core.close();
		const legacy = new Database(dbFile);
		legacy.exec(`ALTER TABLE objectives DROP COLUMN requested;
			UPDATE objectives SET delivery='pr' WHERE id='open';
			INSERT INTO flexible_deliveries VALUES('open');
			UPDATE results SET data=json_remove(data,'$.deliverables');`);
		legacy.close();
		core = new Kiros(root);
		expect(api("objective.get", { id: "open" })).toMatchObject({
			requestedDeliverables: [],
		});
		expect(api("objective.get", { id: "old" })).toMatchObject({
			requestedDeliverables: ["report"],
		});
		expect(api("result.get", { id: "old" })).toMatchObject({
			review: "Original report",
			deliverables: [{ kind: "report" }],
		});
	} finally {
		core.close();
		rmSync(root, { recursive: true, force: true });
	}
});
