import { Database } from "bun:sqlite";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { publish } from "./github";
import {
	configure,
	delivery,
	git,
	type Practices,
	project,
	settings,
} from "./project";
import type { Review } from "./review";
import { checkout, snapshot } from "./workspace";

function required(value: unknown, label: string): string {
	if (typeof value !== "string" || !value.trim())
		throw Error(`Missing ${label}.`);
	return value.trim();
}

type Objective = {
	id: string;
	intent: string;
	delivery: string;
	status: string;
	base: string | null;
	branch: string | null;
	workspace: string | null;
	practices: string | null;
	source: string | null;
};
type Result = ReturnType<typeof snapshot> & { review: string; url?: string };
export type Request = { method: string; params?: Record<string, unknown> };

export class Kiros {
	readonly root: string;
	readonly state: string;
	private db: Database;
	constructor(cwd: string) {
		const { root, state } = project(cwd);
		this.root = root;
		this.state = state;
		mkdirSync(state, { recursive: true, mode: 0o700 });
		this.db = new Database(join(state, "core.sqlite3"), { strict: true });
		this.db.exec(`PRAGMA busy_timeout=10000;
      PRAGMA journal_mode=WAL;
      PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS objectives(id TEXT PRIMARY KEY, intent TEXT NOT NULL, delivery TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', base TEXT, branch TEXT, workspace TEXT, practices TEXT, source TEXT REFERENCES objectives(id));
      CREATE TABLE IF NOT EXISTS results(number INTEGER PRIMARY KEY, objective TEXT NOT NULL REFERENCES objectives(id), data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS publications(objective TEXT PRIMARY KEY REFERENCES objectives(id), head TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS notes(number INTEGER PRIMARY KEY, objective TEXT NOT NULL REFERENCES objectives(id), kind TEXT NOT NULL, text TEXT NOT NULL);`);
	}
	close() {
		this.db.close();
	}
	private objective(id: unknown) {
		const row = this.db
			.query<Objective, [string]>("SELECT * FROM objectives WHERE id=?")
			.get(required(id, "objective id"));
		if (!row) throw Error("Unknown objective.");
		return row;
	}
	private view(row: Objective) {
		return {
			...row,
			practices: row.practices
				? (JSON.parse(row.practices) as Practices)
				: null,
			notes: this.db
				.query(
					"SELECT number,kind,text FROM notes WHERE objective=? ORDER BY number",
				)
				.all(row.id),
			results: this.db
				.query(
					"SELECT number,json_extract(data,'$.head') AS head,json_extract(data,'$.url') AS url FROM results WHERE objective=? ORDER BY number",
				)
				.all(row.id),
		};
	}
	private start(id: unknown) {
		// Persist the intended base before creating a worktree so a retry can recover it.
		this.db
			.transaction(() => {
				const row = this.objective(id);
				if (row.base) return;
				const config = settings(this.root);
				if (!config.configured)
					throw Error("Configure the repository with kiros setup first.");
				const base = git(this.root, "rev-parse", "HEAD").trim();
				const branch = git(this.root, "branch", "--show-current").trim();
				this.db
					.query("UPDATE objectives SET base=?,branch=?,practices=? WHERE id=?")
					.run(base, branch, JSON.stringify(config.practices), row.id);
			})
			.immediate();
		return this.db
			.transaction(() => {
				const row = this.objective(id);
				if (row.workspace) {
					if (!existsSync(row.workspace))
						throw Error(`Objective checkout is missing: ${row.workspace}`);
				} else {
					const dir = checkout(
						this.root,
						this.state,
						row.id,
						required(row.base, "baseline"),
					);
					this.db
						.query(
							"UPDATE objectives SET workspace=?,status='active' WHERE id=?",
						)
						.run(dir, row.id);
				}
				return this.view(this.objective(id));
			})
			.immediate();
	}
	private finish(id: unknown, body: unknown) {
		const row = this.objective(id);
		if (!row.workspace || !row.base || !row.practices)
			throw Error("Start this objective first.");
		const review = required(body, "review or report Markdown");
		const result: Result = {
			...snapshot(
				row.workspace,
				row.base,
				(JSON.parse(row.practices) as Practices).checks,
			),
			review,
		};
		return this.db
			.transaction(() => {
				if (
					git(row.workspace as string, "rev-parse", "HEAD").trim() !==
					result.head
				)
					throw Error("Checkout moved during verification. Run finish again.");
				git(
					this.root,
					"update-ref",
					`refs/kiros/results/${Buffer.from(row.id).toString("hex")}/${result.head}`,
					result.head,
				);
				const previous = this.latest(row.id);
				if (previous && previous.data === JSON.stringify(result))
					return { number: previous.number, ...result };
				const saved = this.db
					.query("INSERT INTO results(objective,data) VALUES(?,?)")
					.run(row.id, JSON.stringify(result));
				this.db
					.query("UPDATE objectives SET status=? WHERE id=?")
					.run(
						result.checks.some((c) => !c.passed) ? "needs_attention" : "ready",
						row.id,
					);
				return { number: Number(saved.lastInsertRowid), ...result };
			})
			.immediate();
	}
	private latest(id: string) {
		return this.db
			.query<{ number: number; data: string }, [string]>(
				"SELECT number,data FROM results WHERE objective=? ORDER BY number DESC LIMIT 1",
			)
			.get(id);
	}
	call({ method, params: p = {} }: Request): unknown {
		switch (method) {
			case "project.inspect":
				return settings(this.root);
			case "project.configure":
				return this.db
					.transaction(() => configure(this.root, p.practices, p.previous))
					.immediate();
			case "objective.add": {
				const intent = required(p.intent, "objective");
				const format = delivery(
					p.delivery ?? settings(this.root).practices.delivery,
				);
				const source = p.source ? this.objective(p.source).id : null;
				const id = p.id === undefined ? randomUUID() : required(p.id, "id");
				if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,80}$/.test(id))
					throw Error("Invalid objective id.");
				this.db
					.query(
						"INSERT INTO objectives(id,intent,delivery,source) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING",
					)
					.run(id, intent, format, source);
				const row = this.objective(id);
				if (
					row.intent !== intent ||
					(p.delivery !== undefined && row.delivery !== format) ||
					row.source !== source
				)
					throw Error("Objective id already belongs to a different request.");
				return this.view(row);
			}
			case "objective.list":
				return this.db
					.query(
						"SELECT id,intent,delivery,status,source FROM objectives ORDER BY rowid",
					)
					.all();
			case "objective.get":
				return this.view(this.objective(p.id));
			case "objective.start":
				return this.start(p.id);
			case "objective.finish":
				return this.finish(p.id, p.body);
			case "result.get": {
				const row = this.objective(p.id);
				const saved =
					p.number === undefined
						? this.latest(row.id)
						: this.db
								.query<{ number: number; data: string }, [string, number]>(
									"SELECT number,data FROM results WHERE objective=? AND number=?",
								)
								.get(row.id, Number(p.number));
				if (!saved) throw Error("No saved result.");
				const data = JSON.parse(saved.data) as Result;
				const current =
					row.workspace && existsSync(row.workspace)
						? git(row.workspace, "rev-parse", "HEAD").trim()
						: null;
				return {
					number: saved.number,
					...data,
					current,
					stale: current === null ? null : current !== data.head,
				};
			}
			case "result.publish": {
				const row = this.objective(p.id);
				if (row.delivery !== "pr")
					throw Error("This objective was not requested as a PR.");
				const result = this.call({
					method: "result.get",
					params: { id: row.id },
				}) as Review;
				const published = this.db
					.query<{ head: string }, [string]>(
						"SELECT head FROM publications WHERE objective=?",
					)
					.get(row.id);
				const url = publish(
					this.root,
					row.id,
					row.intent,
					row.branch ?? "",
					result,
					published?.head,
					() =>
						this.db
							.query(
								"INSERT INTO publications(objective,head) VALUES(?,?) ON CONFLICT(objective) DO UPDATE SET head=excluded.head",
							)
							.run(row.id, result.head),
				);
				this.db
					.query(
						"INSERT INTO notes(objective,kind,text) SELECT ?, 'pr', ? WHERE NOT EXISTS (SELECT 1 FROM notes WHERE objective=? AND kind='pr' AND text=?)",
					)
					.run(row.id, url, row.id, url);
				return { url, head: result.head };
			}
			case "objective.note": {
				const row = this.objective(p.id);
				const kind = required(p.kind ?? "comment", "kind");
				this.db
					.query("INSERT INTO notes(objective,kind,text) VALUES(?,?,?)")
					.run(row.id, kind, required(p.text, "note"));
				return this.view(row);
			}
			case "improvement.list":
				return this.db
					.query(
						"SELECT text,count(*) AS occurrences,group_concat(objective) AS objectives FROM notes WHERE kind='friction' GROUP BY text ORDER BY occurrences DESC,text",
					)
					.all();
			default:
				throw Error(`Unknown API method: ${method}`);
		}
	}
}
