import { Database } from "bun:sqlite";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { readPlan, stepIds } from "./plan";
import { configure, git, required, settings } from "./project";

type Entry = {
	blocks?: string;
	ref: string;
	objective: string;
	kind: "decision" | "notice" | "improvement";
	category: string;
	priority: "routine" | "normal" | "critical";
	text: string;
	evidence: string;
	recommendation: string;
	answer: string | null;
	resolution: string | null;
};
type Params = Record<string, unknown>;

function catalog() {
	const home =
		process.env.KIROS_HOME || join(homedir(), ".local", "share", "kiros");
	mkdirSync(home, { recursive: true, mode: 0o700 });
	const db = new Database(join(home, "inbox-index.sqlite3"));
	db.exec(
		"PRAGMA busy_timeout=10000; CREATE TABLE IF NOT EXISTS projects(file TEXT PRIMARY KEY,root TEXT NOT NULL)",
	);
	return db;
}
function primaryCheckout(root: string) {
	const entries = git(root, "worktree", "list", "--porcelain", "-z").split(
		"\0\0",
	);
	const worktree = entries.find(
		(entry) =>
			entry.startsWith("worktree ") &&
			!entry.split("\0").includes("bare") &&
			!entry.includes("\0prunable"),
	);
	if (!worktree) throw Error("No primary working checkout.");
	return worktree.split("\0")[0].slice("worktree ".length);
}
function remember(root: string, file: string) {
	const db = catalog();
	try {
		db.query(
			"INSERT INTO projects VALUES(?,?) ON CONFLICT(file) DO UPDATE SET root=excluded.root",
		).run(file, root);
	} finally {
		db.close();
	}
}

export function inboxItem(row: Entry) {
	return { ...row, blocks: JSON.parse(row.blocks ?? "[]") as string[] };
}
export function objectiveEntries(db: Database, id: string) {
	return db
		.query<Entry, [string]>(
			"SELECT * FROM inbox WHERE objective=? ORDER BY rowid",
		)
		.all(id)
		.map(inboxItem);
}
export function openEntries(db: Database) {
	return db
		.query<Entry, []>(
			"SELECT * FROM inbox WHERE answer IS NULL ORDER BY CASE priority WHEN 'critical' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, rowid",
		)
		.all()
		.map(inboxItem);
}
export function sharedInbox() {
	const index = catalog();
	try {
		const items = [];
		const unavailable: string[] = [];
		for (const { file, root } of index
			.query<{ file: string; root: string }, []>(
				"SELECT file,root FROM projects ORDER BY root",
			)
			.all()) {
			let db: Database | undefined;
			try {
				db = new Database(file, { readonly: true });
				db.exec("PRAGMA busy_timeout=1000");
				items.push(...openEntries(db).map((item) => ({ ...item, repo: root })));
			} catch {
				unavailable.push(root);
			} finally {
				db?.close();
			}
		}
		const rank = { critical: 0, normal: 1, routine: 2 };
		return {
			items: items.sort((a, b) => rank[a.priority] - rank[b.priority]),
			unavailable,
		};
	} finally {
		index.close();
	}
}

export function privateInstructions(db: Database) {
	return db
		.query<{ text: string }, []>(
			"SELECT text FROM inbox WHERE kind='improvement' AND answer='private' GROUP BY text ORDER BY min(rowid)",
		)
		.all()
		.map((row) => row.text);
}

export function submitEntry(
	db: Database,
	root: string,
	file: string,
	id: string,
	kind: Entry["kind"],
	p: Params,
) {
	const scope = stepIds(p.blocks === undefined ? [] : p.blocks, "blocks");
	if (scope.length && kind !== "decision")
		throw Error("Only decisions can block steps.");
	const key = required(p.key ?? randomUUID(), "request key");
	const category = required(p.category ?? kind, "category");
	const priority = ["authorization", "destructive", "security"].includes(
		category,
	)
		? "critical"
		: (p.priority ?? "normal");
	if (
		priority !== "critical" &&
		priority !== "normal" &&
		priority !== "routine"
	)
		throw Error("Invalid priority.");
	const text = required(p.text, "text");
	const evidence =
		kind === "decision" && priority !== "critical"
			? required(p.evidence, "investigation evidence")
			: required(p.evidence ?? "Unspecified", "evidence");
	const recommendation =
		p.recommendation === undefined
			? ""
			: required(p.recommendation, "recommendation");
	const previous = db
		.query<Entry, [string, string]>(
			"SELECT * FROM inbox WHERE objective=? AND key=?",
		)
		.get(id, key);
	if (previous) {
		if (
			JSON.stringify(scope) !== (previous.blocks ?? "[]") ||
			previous.kind !== kind ||
			previous.priority !== priority ||
			previous.category !== category ||
			previous.text !== text ||
			previous.evidence !== evidence ||
			previous.recommendation !== recommendation
		)
			throw Error("Request key already used for a different item.");
		return inboxItem(previous);
	}
	if (scope.length) {
		const steps = readPlan(db, id)?.steps ?? [];
		for (const target of scope)
			if (!steps.some((s) => s.id === target && !s.evidence))
				throw Error(`Unknown or completed step: ${target}`);
	}
	// The catalog holds only paths. Each repository remains authoritative for its decisions.
	const primary = primaryCheckout(root);
	remember(primary, file);
	const auto =
		kind === "decision" &&
		priority === "routine" &&
		recommendation &&
		settings(primary).practices.autoDecide?.includes(category);
	const ref = randomUUID();
	db.query(`INSERT INTO inbox(ref,objective,key,kind,category,priority,text,evidence,recommendation,answer,resolution,blocks)
		VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(
		ref,
		id,
		key,
		kind,
		category,
		priority,
		text,
		evidence,
		recommendation,
		auto ? recommendation : null,
		auto ? "policy" : null,
		JSON.stringify(scope),
	);
	return inboxItem(
		db
			.query<Entry, [string]>("SELECT * FROM inbox WHERE ref=?")
			.get(ref) as Entry,
	);
}

export function resolveEntry(
	db: Database,
	root: string,
	ref: string,
	answer: string,
) {
	const entry = db
		.query<Entry, [string]>("SELECT * FROM inbox WHERE ref=?")
		.get(ref);
	if (!entry) throw Error("Unknown inbox item in this repository.");
	if (entry.answer !== null && entry.answer !== answer)
		throw Error("Item was already answered differently.");
	if (entry.answer !== null) return inboxItem(entry);
	if (entry.kind === "improvement") {
		if (!["private", "project", "decline"].includes(answer))
			throw Error("Choose private, project or decline.");
		if (answer === "project") {
			const primary = primaryCheckout(root);
			const current = settings(primary);
			if (!current.configured) throw Error("Configure the repository first.");
			const additions = current.practices.guidance ?? [];
			if (!additions.includes(entry.text))
				configure(
					primary,
					{ ...current.practices, guidance: [...additions, entry.text] },
					current.practices,
				);
		}
	}
	db.query("UPDATE inbox SET answer=?,resolution='human' WHERE ref=?").run(
		answer,
		ref,
	);
	return inboxItem({ ...entry, answer, resolution: "human" });
}
