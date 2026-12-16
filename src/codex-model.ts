import type { Database } from "bun:sqlite";
import { randomUUID } from "node:crypto";
import {
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

function preferenceFile() {
	return join(
		process.env.KIROS_HOME || join(homedir(), ".local", "share", "kiros"),
		"codex-model",
	);
}

function modelName(value: unknown) {
	if (typeof value !== "string" || !value || /^-|[\s\0]/.test(value))
		throw Error(
			"Invalid Codex model. Use a model name without whitespace or a leading dash.",
		);
	return value;
}

export function codexModel(db: Database, id?: string) {
	if (id !== undefined) {
		const override = db
			.query<{ model: string }, [string]>(
				"SELECT model FROM codex_models WHERE objective=?",
			)
			.get(id);
		if (override) return { model: override.model, source: "objective" };
	}
	try {
		return {
			model: modelName(readFileSync(preferenceFile(), "utf8").trim()),
			source: "user",
		};
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
		return { model: "gpt-6.2-sol", source: "default" };
	}
}

export function setCodexModel(
	db: Database,
	id: string | undefined,
	value: unknown,
) {
	const model = value === null ? null : modelName(value);
	if (id !== undefined) {
		if (model === null)
			db.query("DELETE FROM codex_models WHERE objective=?").run(id);
		else
			db.query(
				"INSERT OR REPLACE INTO codex_models(objective,model) VALUES(?,?)",
			).run(id, model);
	} else {
		const file = preferenceFile();
		if (model === null) rmSync(file, { force: true });
		else {
			mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
			const temp = `${file}.${randomUUID()}`;
			try {
				writeFileSync(temp, model, { flag: "wx", mode: 0o600 });
				renameSync(temp, file);
			} finally {
				rmSync(temp, { force: true });
			}
		}
	}
	return codexModel(db, id);
}
