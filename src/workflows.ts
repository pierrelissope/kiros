import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";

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

export async function workflows(kind: "skill" | "playbook", args: string[]) {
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
	return path;
}

export async function installSkills() {
	const home = process.env.KIROS_SKILL_HOME ?? homedir();
	const root = await workflowRoot();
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
	for (const { file, content } of files) {
		mkdirSync(dirname(file), { recursive: true });
		const marker = join(dirname(file), ".kiros-installed");
		writeFileSync(file, content);
		writeFileSync(marker, digest(content));
		console.log(file);
	}
}
