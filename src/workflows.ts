import {
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	readlinkSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { git } from "./project";
import { saveGuide } from "./project-memory";

export const bugFixGuide = "playbooks/bug-fix.md";

function projectBugFix(root: string) {
	const memory = join(root, ".kiros");
	const guides = join(memory, "playbooks");
	for (const path of [memory, guides]) {
		const stat = lstatSync(path, { throwIfNoEntry: false });
		if (stat && !stat.isDirectory()) return null;
	}
	const file = join(memory, bugFixGuide);
	try {
		git(root, "check-ignore", "--no-index", "--quiet", "--", file);
		return null;
	} catch (error) {
		if ((error as { status?: number }).status !== 1) throw error;
	}
	return { file, stat: lstatSync(file, { throwIfNoEntry: false }) };
}

export function canShareBugFix(root: string) {
	const guide = projectBugFix(root);
	return guide !== null && !guide.stat;
}

export async function shareBugFix(root: string) {
	const bundled = await workflows("playbook", ["bug-fix"], null);
	if (!canShareBugFix(root)) return false;
	saveGuide(root, bugFixGuide, readFileSync(bundled, "utf8"), null);
	return true;
}

async function workflowRoot() {
	if (!Bun.main.startsWith("/$bunfs/"))
		return resolve(import.meta.dir, "../skills");
	const { bundle } = await import("./embedded-workflows");
	const base = resolve(
		process.env.KIROS_SKILL_HOME ?? homedir(),
		".local/share/kiros/workflows",
	);
	const root = join(base, bundle.digest);
	if (existsSync(root)) return root;
	mkdirSync(base, { recursive: true });
	const stage = mkdtempSync(join(base, ".install-"));
	try {
		const files: [string, string, number][] = JSON.parse(
			gunzipSync(Buffer.from(bundle.data, "base64")).toString(),
		);
		for (const [file, contents, mode] of files) {
			const path = join(stage, file);
			mkdirSync(dirname(path), { recursive: true });
			writeFileSync(path, Buffer.from(contents, "base64"), { mode });
		}
		try {
			renameSync(stage, root);
		} catch (error) {
			// A concurrent installer can publish the same complete bundle first.
			if (!existsSync(root)) throw error;
		}
	} finally {
		rmSync(stage, { recursive: true, force: true });
	}
	return root;
}

export async function workflows(
	kind: "skill" | "playbook",
	args: string[],
	cwd: string | null = process.cwd(),
) {
	const root = await workflowRoot();
	const skills = join(root, "pstack/skills");
	const playbooks = join(skills, "poteto-mode/playbooks");
	const files = new Map<string, string>();
	if (kind === "skill") {
		for (const dir of [root, skills]) {
			for (const entry of readdirSync(dir, { withFileTypes: true })) {
				const file = join(dir, entry.name, "SKILL.md");
				if (entry.isDirectory() && existsSync(file))
					files.set(entry.name, file);
			}
		}
	} else {
		for (const name of readdirSync(playbooks))
			if (name.endsWith(".md"))
				files.set(name.slice(0, -3), join(playbooks, name));
	}
	if (!args.length) return [...files.keys()].sort().join("\n");
	if (args.length !== 1) throw Error(`Usage: kiros ${kind} [NAME]`);
	const path = files.get(args[0]);
	if (!path)
		throw Error(
			`Unknown ${kind}: ${args[0]}. Run kiros ${kind} to list names.`,
		);
	if (kind === "playbook" && args[0] === "bug-fix" && cwd !== null) {
		let projectRoot: string;
		try {
			projectRoot = git(cwd, "rev-parse", "--show-toplevel").trim();
		} catch {
			return path;
		}
		const guide = projectBugFix(projectRoot);
		if (guide?.stat?.isFile()) return guide.file;
	}
	return path;
}

export async function installSkills() {
	const home = process.env.KIROS_SKILL_HOME ?? homedir();
	const root = await workflowRoot();
	const router = join(root, "pstack/skills/poteto-mode");
	const native = resolve(home, ".local/share/kiros/native");
	const current = join(native, "poteto-mode");
	const links = [".agents", ".claude"].map((dir) =>
		resolve(home, dir, "skills/poteto-mode"),
	);
	for (const link of links) {
		const existing = lstatSync(link, { throwIfNoEntry: false });
		if (
			existing &&
			!(existing.isSymbolicLink() && readlinkSync(link) === current)
		)
			throw Error(`Another poteto-mode skill is already installed: ${link}`);
	}
	const files = ["kiros", "kiros-feature-review"].flatMap((name) => {
		const content = readFileSync(join(root, name, "SKILL.md"), "utf8");
		return [".agents", ".claude"].map((dir) => ({
			file: join(home, dir, "skills", name, "SKILL.md"),
			content,
		}));
	});
	const digest = (value: string) =>
		new Bun.CryptoHasher("sha256").update(value).digest("hex");
	for (const { file, content } of files) {
		const marker = join(dirname(file), ".kiros-installed");
		if (existsSync(file)) {
			const current = readFileSync(file, "utf8");
			if (
				current !== content &&
				(!existsSync(marker) ||
					readFileSync(marker, "utf8") !== digest(current))
			)
				throw Error(`Existing skill contains custom changes: ${file}`);
		}
	}
	// One shared pointer keeps both runtimes on the same catalog across upgrades.
	mkdirSync(native, { recursive: true });
	const stage = mkdtempSync(join(native, ".router-"));
	try {
		const next = join(stage, "poteto-mode");
		symlinkSync(router, next, "dir");
		renameSync(next, current);
	} finally {
		rmSync(stage, { recursive: true, force: true });
	}
	for (const link of links) {
		mkdirSync(dirname(link), { recursive: true });
		try {
			symlinkSync(current, link, "dir");
		} catch (error) {
			if (
				(error as NodeJS.ErrnoException).code !== "EEXIST" ||
				readlinkSync(link) !== current
			)
				throw error;
		}
	}
	for (const { file, content } of files) {
		mkdirSync(dirname(file), { recursive: true });
		const marker = join(dirname(file), ".kiros-installed");
		writeFileSync(file, content);
		writeFileSync(marker, digest(content));
		console.log(file);
	}
}
