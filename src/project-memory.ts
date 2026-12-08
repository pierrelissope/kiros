import { createHash, randomUUID } from "node:crypto";
import {
	linkSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

const maxBytes = 128 * 1024;
const markdown = /\.md$/i;
const validName = /^[^./\\\p{Cc}][^/\\\p{Cc}]*$/u;

function directory(path: string, create = false) {
	const stat = lstatSync(path, { throwIfNoEntry: false });
	if (stat) {
		if (!stat.isDirectory())
			throw Error("Expected a project memory directory.");
		return true;
	}
	if (create) mkdirSync(path);
	return create;
}

function guidePath(root: string, name: unknown, create = false) {
	if (
		typeof name !== "string" ||
		name.length > 512 ||
		!markdown.test(name) ||
		!name.split("/").every((part) => validName.test(part))
	)
		throw Error(
			"Choose a Markdown path inside .kiros, such as guides/testing.md.",
		);

	const segments = name.split("/");
	const file = segments.pop() as string;
	let dir = join(root, ".kiros");
	if (!directory(dir, create)) throw Error("Guide not found.");
	for (const segment of segments) {
		dir = join(dir, segment);
		if (!directory(dir, create)) throw Error("Guide not found.");
	}
	return join(dir, file);
}

export function listGuides(root: string) {
	const base = join(root, ".kiros");
	if (!directory(base)) return [];
	const paths: string[] = [];
	function walk(dir: string, prefix: string) {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			if (!validName.test(entry.name)) continue;
			const path = prefix + entry.name;
			if (path.length > 512) continue;
			if (entry.isDirectory()) walk(join(dir, entry.name), `${path}/`);
			else if (entry.isFile() && markdown.test(path)) paths.push(path);
		}
	}
	walk(base, "");
	return paths.sort((a, b) => a.localeCompare(b));
}

function read(path: string) {
	const stat = lstatSync(path, { throwIfNoEntry: false });
	if (!stat) return null;
	if (!stat.isFile()) throw Error("Expected a regular Markdown file.");
	if (stat.size > maxBytes)
		throw Error("This guide exceeds the 128 KiB editor limit.");
	const bytes = readFileSync(path);
	return {
		body: new TextDecoder("utf-8", { fatal: true }).decode(bytes),
		revision: createHash("sha256").update(bytes).digest("hex"),
		mode: stat.mode & 0o777,
	};
}

export function readGuide(root: string, name: unknown) {
	const guide = read(guidePath(root, name));
	if (!guide) throw Error("Guide not found.");
	return { body: guide.body, revision: guide.revision };
}

export function saveGuide(
	root: string,
	name: unknown,
	body: unknown,
	revision: unknown,
) {
	if (typeof body !== "string" || Buffer.byteLength(body) > maxBytes)
		throw Error("Provide Markdown text of at most 128 KiB.");
	if (revision !== null && typeof revision !== "string")
		throw Error("Reload the guide before saving.");
	const path = guidePath(root, name, revision === null);
	const current = read(path);
	if ((current?.revision ?? null) !== revision)
		throw Error(
			"This guide changed since you opened it. Reopen it before saving.",
		);
	if (current?.body === body) return;
	const temp = join(dirname(path), `.kiros-${randomUUID()}.tmp`);
	writeFileSync(temp, body, { flag: "wx", mode: current?.mode ?? 0o666 });
	try {
		if (current) renameSync(temp, path);
		else linkSync(temp, path);
	} finally {
		if (lstatSync(temp, { throwIfNoEntry: false })) unlinkSync(temp);
	}
}
