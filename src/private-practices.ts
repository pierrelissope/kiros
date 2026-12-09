import type { Database } from "bun:sqlite";
import { required } from "./project";

export type PrivatePractice = {
	id: number;
	text: string;
	revision: number;
};

export function migratePrivatePractices(db: Database) {
	const exists = () =>
		db
			.query(
				"SELECT 1 FROM sqlite_schema WHERE name='private_practices' AND type='table'",
			)
			.get();
	if (exists()) return;
	db.transaction(() => {
		if (exists()) return;
		db.exec(`
			CREATE TABLE private_practices(
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				text TEXT NOT NULL UNIQUE,
				revision INTEGER NOT NULL DEFAULT 1
			);
			INSERT INTO private_practices(text)
			SELECT text FROM inbox WHERE kind='improvement' AND answer='private'
			GROUP BY text ORDER BY min(rowid);
		`);
	}).immediate();
}

export function listPrivatePractices(db: Database) {
	return db
		.query<PrivatePractice, []>(
			"SELECT id,text,revision FROM private_practices ORDER BY id",
		)
		.all();
}

export function privateInstructions(db: Database) {
	return listPrivatePractices(db).map((practice) => practice.text);
}

function practiceByText(db: Database, text: string) {
	return db
		.query<PrivatePractice, [string]>(
			"SELECT id,text,revision FROM private_practices WHERE text=?",
		)
		.get(text);
}

export function addPrivatePractice(db: Database, value: unknown) {
	const text = required(value, "private practice text");
	return (
		practiceByText(db, text) ??
		db
			.query<PrivatePractice, [string]>(
				"INSERT INTO private_practices(text) VALUES(?) RETURNING id,text,revision",
			)
			.get(text)
	);
}

function positiveInteger(value: unknown, label: string) {
	if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1)
		throw Error(
			`Invalid private practice ${label}. Expected a positive integer.`,
		);
	return value;
}

function currentPractice(db: Database, value: unknown, revision: unknown) {
	const id = positiveInteger(value, "id");
	const expected = positiveInteger(revision, "revision");
	const practice = db
		.query<PrivatePractice, [number]>(
			"SELECT id,text,revision FROM private_practices WHERE id=?",
		)
		.get(id);
	if (!practice) throw Error("Unknown private practice.");
	if (practice.revision !== expected)
		throw Error("Private practice changed. Reload it before trying again.");
	return practice;
}

export function updatePrivatePractice(
	db: Database,
	id: unknown,
	revision: unknown,
	value: unknown,
) {
	const text = required(value, "private practice text");
	const practice = currentPractice(db, id, revision);
	if (practice.text === text) return practice;
	if (practiceByText(db, text)) throw Error("Private practice already exists.");
	return db
		.query<PrivatePractice, [string, number]>(
			"UPDATE private_practices SET text=?,revision=revision+1 WHERE id=? RETURNING id,text,revision",
		)
		.get(text, practice.id);
}

export function deletePrivatePractice(
	db: Database,
	id: unknown,
	revision: unknown,
) {
	const practice = currentPractice(db, id, revision);
	db.query("DELETE FROM private_practices WHERE id=?").run(practice.id);
	return { deleted: true };
}
