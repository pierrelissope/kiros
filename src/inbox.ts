import { Database } from "bun:sqlite";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { recordAdoption } from "./learning";
import { readPlan, stepIds } from "./plan";
import { configure, git, required, settings } from "./project";

type Entry = {
	blocks?: string;
	details?: string;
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

type Details = {
	owner?: string;
	options?: string[];
	cause?: string;
	practice?: string;
	expiresAt?: string;
	revision?: number;
	renewedUntil?: string | null;
	reason?: string;
};
function deadline(value: unknown) {
	if (value === undefined || value === null) return undefined;
	const iso = required(value, "expiry");
	const time = Date.parse(iso);
	if (
		!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(
			iso,
		) ||
		!Number.isFinite(time)
	)
		throw Error("Invalid decision expiry.");
	return new Date(time).toISOString();
}
function negativeAnswer(answer: string): "rejected" | "expired" | undefined {
	if (/^(expired|expiré)$/i.test(answer)) return "expired";
	if (/^(reject(ed)?|denied|decline(d)?|refusé|refuser)$/i.test(answer))
		return "rejected";
	return undefined;
}
function requestDetails(p: Params): Details {
	if (
		p.options !== undefined &&
		(!Array.isArray(p.options) || !p.options.length)
	)
		throw Error("Expected a non-empty list of options.");
	const options = (p.options as unknown[] | undefined)?.map((x) =>
		required(x, "decision option"),
	);
	if (options && new Set(options).size !== options.length)
		throw Error("Duplicate decision options.");
	return {
		owner: required(p.owner ?? "operator", "decision owner"),
		options,
		expiresAt: deadline(p.expiresAt),
		cause: p.cause === undefined ? undefined : required(p.cause, "cause"),
		practice:
			p.practice === undefined ? undefined : required(p.practice, "practice"),
	};
}
export function inboxItem(row: Entry) {
	const { details: json, ...entry } = row;
	const details: Details = JSON.parse(json ?? "{}");
	const expiresAt =
		details.renewedUntil === undefined
			? details.expiresAt
			: details.renewedUntil;
	let status = "pending";
	if (row.answer !== null) status = "answered";
	else if (row.resolution === "rejected" || row.resolution === "expired")
		status = row.resolution;
	else if (expiresAt && Date.parse(expiresAt) <= Date.now()) status = "expired";
	return {
		...entry,
		blocks: JSON.parse(row.blocks ?? "[]") as string[],
		...details,
		owner: details.owner ?? "operator",
		options: details.options ?? [],
		revision: details.revision ?? 0,
		expiresAt,
		status,
	};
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
			"SELECT * FROM inbox WHERE answer IS NULL AND objective IN (SELECT id FROM objectives WHERE status NOT IN ('stopped','deleted')) ORDER BY CASE priority WHEN 'critical' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, rowid",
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

	const category = required(p.category ?? kind, "category");
	const priority = ["authorization", "destructive", "security"].includes(
		category.toLowerCase(),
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
	const details = kind === "decision" ? requestDetails(p) : {};
	const key = required(
		p.key ??
			(kind === "decision"
				? "ask-" +
					createHash("sha256")
						.update(JSON.stringify([category, text, scope, details.owner]))
						.digest("hex")
				: randomUUID()),
		"request key",
	);
	const previous = db
		.query<Entry, [string, string]>(
			"SELECT * FROM inbox WHERE objective=? AND key=?",
		)
		.get(id, key);
	if (previous) {
		const original: Details = JSON.parse(previous.details ?? "{}");
		if (
			kind === "decision" &&
			JSON.stringify(requestDetails(original)) !== JSON.stringify(details)
		)
			throw Error("Request key already used with different decision details.");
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
		!negativeAnswer(recommendation) &&
		!/^(no|non)$/i.test(recommendation) &&
		details.owner === "operator" &&
		!["product", "policy", "approval", "authority"].includes(
			category.toLowerCase(),
		) &&
		!details.expiresAt &&
		(!details.options || details.options.includes(recommendation)) &&
		recommendation &&
		settings(primary).practices.autoDecide?.includes(category);
	const ref = randomUUID();
	db.query(`INSERT INTO inbox(ref,objective,key,kind,category,priority,text,evidence,recommendation,answer,resolution,blocks,details)
			VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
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
		JSON.stringify(details),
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
	p: Params = {},
) {
	const entry = db
		.query<Entry, [string]>(
			"SELECT * FROM inbox WHERE ref=? AND objective IN (SELECT id FROM objectives WHERE status NOT IN ('stopped','deleted'))",
		)
		.get(ref);
	if (!entry) throw Error("Unknown inbox item in this repository.");
	if (p.custom !== undefined && typeof p.custom !== "boolean")
		throw Error("Expected a boolean for custom.");
	if (entry.kind === "decision") {
		const current = inboxItem(entry);
		if ((p.revision ?? 0) !== current.revision)
			throw Error("Decision revision changed. Read the current question.");
		const denial =
			/^(no|non)$/i.test(answer) &&
			(!current.options.includes(answer) ||
				[
					"approval",
					"authorization",
					"authority",
					"security",
					"policy",
					"destructive",
				].includes(entry.category.toLowerCase()));
		const outcome =
			p.outcome === "rejected" || p.outcome === "expired"
				? p.outcome
				: (negativeAnswer(answer) ??
					(denial ? "rejected" : (p.outcome ?? "answered")));
		if (
			outcome !== "answered" &&
			outcome !== "rejected" &&
			outcome !== "expired"
		)
			throw Error("Unknown decision outcome.");
		if (outcome !== "answered") {
			if (current.status === outcome && current.reason === answer)
				return current;
			if (entry.answer !== null || current.status === "rejected")
				throw Error("Decision already resolved.");
			const details = { ...JSON.parse(entry.details ?? "{}"), reason: answer };
			db.query("UPDATE inbox SET resolution=?,details=? WHERE ref=?").run(
				outcome,
				JSON.stringify(details),
				ref,
			);
			return inboxItem({
				...entry,
				resolution: outcome,
				details: JSON.stringify(details),
			});
		}
		if (current.status === "expired" || current.status === "rejected")
			throw Error(
				"Decision is rejected or expired. Renew it before answering.",
			);
		if (
			!p.custom &&
			current.options.length &&
			!current.options.includes(answer)
		)
			throw Error(
				"Choose one of the recorded options or submit a custom answer.",
			);
	} else if (p.outcome !== undefined)
		throw Error("Only decisions accept an outcome.");
	else if (p.custom !== undefined)
		throw Error("Only decisions accept custom answers.");
	if (entry.answer !== null && entry.answer !== answer)
		throw Error("Item was already answered differently.");
	if (entry.answer !== null) {
		if (
			answer === "implemented" &&
			entry.kind === "improvement" &&
			db
				.query<{ fixCommit: string }, [string]>(
					"SELECT fixCommit FROM measured_practices WHERE proposal=?",
				)
				.get(ref)?.fixCommit !== p.commit
		)
			throw Error("Already recorded a different fix.");
		return inboxItem(entry);
	}
	if (entry.kind === "improvement") {
		if (!["private", "project", "decline", "implemented"].includes(answer))
			throw Error("Choose private, project, implemented or decline.");
		if (answer === "implemented") {
			const commit = required(p.commit, "full fix commit hash");
			if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit))
				throw Error("Expected a full fix commit hash.");
			git(primaryCheckout(root), "merge-base", "--is-ancestor", commit, "HEAD");
			recordAdoption(db, ref, commit);
		} else if (answer !== "decline") recordAdoption(db, ref);
		if (answer === "project") {
			const primary = primaryCheckout(root);
			const current = settings(primary);
			if (!current.configured) throw Error("Configure the repository first.");
			const additions = current.practices.guidance ?? [];
			if (!additions.includes(entry.text))
				configure(
					current,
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

export function renewDecision(db: Database, p: Params) {
	const ref = required(p.ref, "reference");
	const entry = db
		.query<Entry, [string]>(
			"SELECT * FROM inbox WHERE ref=? AND kind='decision' AND objective IN (SELECT id FROM objectives WHERE status NOT IN ('stopped','deleted'))",
		)
		.get(ref);
	if (!entry) throw Error("Unknown decision.");
	const current = inboxItem(entry);
	if (
		p.revision !== current.revision ||
		!["rejected", "expired"].includes(current.status)
	)
		throw Error("Renew the current rejected or expired decision.");
	const expiresAt = deadline(p.expiresAt);
	if (expiresAt && Date.parse(expiresAt) <= Date.now())
		throw Error("Choose a future expiry.");
	const details: Details = JSON.parse(entry.details ?? "{}");
	details.revision = current.revision + 1;
	details.renewedUntil = expiresAt ?? null;
	delete details.reason;
	db.query("UPDATE inbox SET resolution=NULL,details=? WHERE ref=?").run(
		JSON.stringify(details),
		ref,
	);
	return inboxItem({
		...entry,
		resolution: null,
		details: JSON.stringify(details),
	});
}
