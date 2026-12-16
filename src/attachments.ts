import type { Database } from "bun:sqlite";
import { randomUUID } from "node:crypto";
import {
	lstatSync,
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { extname, join } from "node:path";
import { git } from "./project";

export const attachmentLimit = 5 * 1024 * 1024;
const textLimit = 64 * 1024;
const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const textExtensions = new Set([
	".txt",
	".md",
	".markdown",
	".csv",
	".tsv",
	".json",
	".yaml",
	".yml",
	".xml",
]);

export type Attachment = {
	id: string;
	name: string;
	mime: string;
	size: number;
};

type Scope =
	| "request"
	| "objective"
	| "context"
	| "decision"
	| "follow-up"
	| "feedback"
	| "arbitration";

function fileType(name: string, bytes: Uint8Array) {
	const prefix = Buffer.from(bytes.subarray(0, 12));
	const extension = extname(name).toLowerCase();
	const is = (hex: string) => prefix.toString("hex").startsWith(hex);
	if (extension === ".png" && is("89504e470d0a1a0a0000000d"))
		return "image/png";
	if ([".jpg", ".jpeg"].includes(extension) && is("ffd8ff"))
		return "image/jpeg";
	if (extension === ".gif" && (is("474946383761") || is("474946383961")))
		return "image/gif";
	if (
		extension === ".webp" &&
		prefix.toString("ascii", 0, 4) === "RIFF" &&
		prefix.toString("ascii", 8) === "WEBP"
	)
		return "image/webp";
	if (!textExtensions.has(extension))
		throw Error(
			"Choose a PNG, JPEG, GIF, WebP or a supported text specification.",
		);
	if (bytes.length > textLimit)
		throw Error("Text specifications must be 64 KiB or smaller.");
	try {
		const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
		if (
			Array.from(decoded).some(
				(c) => c.charCodeAt(0) < 32 && !"\t\n\r".includes(c),
			)
		)
			throw Error();
	} catch {
		throw Error("Text specifications must contain UTF-8 text.");
	}
	return "text/plain";
}

export class Attachments {
	private directory: string;

	constructor(
		private db: Database,
		state: string,
	) {
		this.directory = join(state, "attachments");
		db.exec(`CREATE TABLE IF NOT EXISTS attachments(
			id TEXT PRIMARY KEY, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL
		);
		CREATE TABLE IF NOT EXISTS attachment_links(
			scope TEXT NOT NULL, subject TEXT NOT NULL, position INTEGER NOT NULL,
			id TEXT NOT NULL REFERENCES attachments(id), PRIMARY KEY(scope,subject,position)
		);`);
	}

	save(name: string, bytes: Uint8Array): Attachment {
		if (
			!name ||
			name !== name.trim() ||
			/[/\\:]/u.test(name) ||
			Array.from(name).some(
				(c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127,
			) ||
			Buffer.byteLength(name) > 160
		)
			throw Error("Invalid attachment name.");
		if (!bytes.length || bytes.length > attachmentLimit)
			throw Error("Attachments must be between 1 byte and 5 MiB.");
		const mime = fileType(name, bytes);
		const id = randomUUID();
		mkdirSync(this.directory, { recursive: true, mode: 0o700 });
		const directory = join(this.directory, id);
		mkdirSync(directory, { mode: 0o700 });
		try {
			writeFileSync(
				join(directory, `file${extname(name).toLowerCase()}`),
				bytes,
				{ flag: "wx", mode: 0o600 },
			);
			this.db
				.query("INSERT INTO attachments VALUES(?,?,?,?)")
				.run(id, name, mime, bytes.length);
			return { id, name, mime, size: bytes.length };
		} catch (error) {
			rmSync(directory, { recursive: true, force: true });
			throw error;
		}
	}

	locate(attachment: Attachment) {
		const path = join(
			this.directory,
			attachment.id,
			`file${extname(attachment.name).toLowerCase()}`,
		);
		return lstatSync(path, { throwIfNoEntry: false })?.isFile()
			? path
			: undefined;
	}

	file(attachment: Attachment) {
		const path = this.locate(attachment);
		if (!path)
			throw Error(`The local attachment file is missing: ${attachment.name}`);
		return path;
	}

	get(id: unknown): Attachment {
		const item =
			typeof id === "string" && idPattern.test(id)
				? this.db
						.query<Attachment, [string]>("SELECT * FROM attachments WHERE id=?")
						.get(id)
				: null;
		if (!item) throw Error("Unknown attachment in this project.");
		return item;
	}

	validate(value: unknown) {
		if (value === undefined) return [];
		if (
			!Array.isArray(value) ||
			value.length > 8 ||
			new Set(value).size !== value.length
		)
			throw Error("Select up to eight distinct attachments.");
		const files = value.map((id) => this.get(id));
		if (files.reduce((total, file) => total + file.size, 0) > 15 * 1024 * 1024)
			throw Error("Attachments must total 15 MiB or less per message.");
		for (const file of files) this.file(file);
		return files;
	}

	list(scope: Scope, subject: string) {
		return this.db
			.query<Attachment, [Scope, string]>(
				"SELECT a.* FROM attachment_links l JOIN attachments a ON a.id=l.id WHERE l.scope=? AND l.subject=? ORDER BY l.position",
			)
			.all(scope, subject);
	}

	assertShareable(
		files: Attachment[],
		dir: string,
		range: string,
		contents: string[],
	) {
		if (!files.length) return;
		const added = new Set(
			git(dir, "rev-list", "--objects", "--no-object-names", range)
				.trim()
				.split("\n"),
		);
		for (const file of files) {
			const path = this.locate(file);
			const image =
				path && file.mime.startsWith("image/")
					? readFileSync(path).toString("base64")
					: undefined;
			if (
				contents.some(
					(text) =>
						text.includes(file.id) ||
						Boolean(path && text.includes(path)) ||
						Boolean(image && text.includes(image)),
				) ||
				(path &&
					image &&
					added.has(git(dir, "hash-object", "--no-filters", "--", path).trim()))
			)
				throw Error(
					"The delivery includes a private attachment. Remove it from the review, deliverables and Git history before sharing.",
				);
		}
	}

	record(scope: Scope, subject: string, value: unknown, fresh: boolean) {
		if (value === undefined) return;
		const files = this.validate(value);
		if (fresh) {
			this.link(scope, subject, files);
			return;
		}
		if (
			JSON.stringify(this.list(scope, subject).map(({ id }) => id)) !==
			JSON.stringify(files.map(({ id }) => id))
		)
			throw Error("This message already has different attachments.");
	}

	link(scope: Scope, subject: string, files: Attachment[]) {
		this.db
			.query("DELETE FROM attachment_links WHERE scope=? AND subject=?")
			.run(scope, subject);
		const insert = this.db.query(
			"INSERT INTO attachment_links VALUES(?,?,?,?)",
		);
		for (const [position, { id }] of files.entries())
			insert.run(scope, subject, position, id);
	}
}
