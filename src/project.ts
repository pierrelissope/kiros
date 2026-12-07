import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
	existsSync,
	linkSync,
	lstatSync,
	mkdirSync,
	readFileSync,
	renameSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";

export function git(cwd: string, ...args: string[]) {
	return execFileSync("git", args, {
		cwd,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
		maxBuffer: 64 * 1024 * 1024,
	});
}

export const formats = ["patch", "pr", "report", "artifact"] as const;
export type Delivery = (typeof formats)[number];
export function delivery(value: unknown): Delivery {
	if (!formats.includes(value as Delivery))
		throw Error("Choose patch, pr, report or artifact.");
	return value as Delivery;
}

export type Practices = {
	delivery: Delivery;
	checks: string[];
	instructions: string;
	autoDecide?: string[];
	guidance?: string[];
};
export function validate(value: unknown): Practices {
	if (!value || typeof value !== "object")
		throw Error("Expected project settings.");
	const p = value as Practices;
	if (
		!Array.isArray(p.checks) ||
		!p.checks.every((c) => typeof c === "string" && c.trim())
	)
		throw Error("checks must be a list of shell commands.");
	if (typeof p.instructions !== "string")
		throw Error("instructions must be text.");
	for (const key of ["autoDecide", "guidance"] as const) {
		if (
			p[key] !== undefined &&
			(!Array.isArray(p[key]) ||
				!p[key].every((x) => typeof x === "string" && x.trim()))
		)
			throw Error(`${key} must be a list of non-empty strings.`);
	}
	return {
		...(p.autoDecide ? { autoDecide: p.autoDecide } : {}),
		...(p.guidance ? { guidance: p.guidance } : {}),
		delivery: delivery(p.delivery),
		checks: p.checks,
		instructions: p.instructions,
	};
}

export function project(cwd: string) {
	const root = git(cwd, "rev-parse", "--show-toplevel").trim();
	const file = join(root, ".kiros", "factory.json");
	const state = join(
		git(root, "rev-parse", "--path-format=absolute", "--git-common-dir").trim(),
		"kiros-core",
	);
	return { root, file, state };
}

export function suggested(root: string): Practices {
	const manifest = join(root, "package.json");
	const pkg = existsSync(manifest)
		? JSON.parse(readFileSync(manifest, "utf8"))
		: {};
	const runner =
		existsSync(join(root, "bun.lock")) || existsSync(join(root, "bun.lockb"))
			? "bun"
			: existsSync(join(root, "pnpm-lock.yaml"))
				? "pnpm"
				: existsSync(join(root, "yarn.lock"))
					? "yarn"
					: "npm";
	let checks = ["test", "lint", "typecheck"]
		.filter((key) => pkg.scripts?.[key])
		.map((key) => `${runner} run ${key}`);
	if (checks.length && (pkg.devDependencies || pkg.dependencies)) {
		if (runner === "bun" || runner === "pnpm")
			checks.unshift(`${runner} install --frozen-lockfile`);
		else if (runner === "npm" && existsSync(join(root, "package-lock.json")))
			checks.unshift("npm ci");
		else checks.unshift(`${runner} install`);
	}
	if (!checks.length && existsSync(join(root, "go.mod")))
		checks = ["go test ./..."];
	if (!checks.length && existsSync(join(root, "Cargo.toml")))
		checks = ["cargo test"];
	return {
		delivery: "pr",
		checks,
		instructions:
			"Follow the repository instructions and use its playbooks when relevant.",
	};
}
// The rule ignores itself and travels with each private copy of the directory.
const localRule = "\n# Kiros local storage\n*\n";
function ignoreRules(root: string) {
	const path = join(root, ".kiros", ".gitignore");
	return lstatSync(path, { throwIfNoEntry: false })?.isFile()
		? readFileSync(path, "utf8")
		: "";
}

function setStorage(current: ReturnType<typeof settings>, mode: unknown) {
	if (mode !== "git" && mode !== "local")
		throw Error("Choose git or local storage.");
	if (
		mode === "local" &&
		(git(current.root, "ls-files", "--", ".kiros") ||
			git(current.root, "diff", "--cached", "--name-only", "--", ".kiros"))
	)
		throw Error(
			"Git tracks .kiros. Run git rm -r --cached -- .kiros and commit the removal before choosing local storage.",
		);
	if (mode === current.storage) return;
	const path = join(current.root, ".kiros", ".gitignore");
	const stat = lstatSync(path, { throwIfNoEntry: false });
	if (stat && !stat.isFile())
		throw Error("Expected a regular .kiros/.gitignore file.");
	const rules = ignoreRules(current.root);
	const next =
		mode === "local" ? rules + localRule : rules.replace(localRule, "");
	if (next) {
		const temp = `${path}.${randomUUID()}`;
		try {
			writeFileSync(temp, next, { flag: "wx" });
			renameSync(temp, path);
		} finally {
			if (existsSync(temp)) unlinkSync(temp);
		}
	} else unlinkSync(path);
}

export function settings(cwd: string) {
	const { root, file } = project(cwd);
	for (const path of [join(root, ".kiros"), file]) {
		if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink())
			throw Error(
				"The .kiros configuration must reside inside the repository.",
			);
	}
	const configured = existsSync(file);
	return {
		root,
		file,
		configured,
		storage: ignoreRules(root).includes(localRule) ? "local" : "git",
		practices: configured
			? validate(JSON.parse(readFileSync(file, "utf8")))
			: suggested(root),
	};
}
export function configure(
	current: ReturnType<typeof settings>,
	value: unknown,
	previous?: unknown,
	storage?: unknown,
) {
	const practices = validate(value);
	const changed =
		!current.configured ||
		JSON.stringify(current.practices) !== JSON.stringify(practices);
	if (
		changed &&
		current.configured &&
		(!previous ||
			JSON.stringify(current.practices) !== JSON.stringify(validate(previous)))
	)
		throw Error("Settings changed. Read the current configuration first.");
	mkdirSync(join(current.root, ".kiros"), { recursive: true });
	if (storage !== undefined) setStorage(current, storage);
	if (!changed) return settings(current.root);
	const temp = `${current.file}.${randomUUID()}`;
	writeFileSync(temp, `${JSON.stringify(practices, null, 2)}\n`);
	try {
		if (current.configured) renameSync(temp, current.file);
		else linkSync(temp, current.file);
	} finally {
		if (existsSync(temp)) unlinkSync(temp);
	}
	return settings(current.root);
}

export const memoryIndex = ".kiros/README.md";

export function setupProject(
	cwd: string,
	value: unknown,
	previous?: unknown,
	storage?: unknown,
) {
	const current = settings(cwd);
	const path = join(current.root, memoryIndex);
	const existing = lstatSync(path, { throwIfNoEntry: false });
	if (existing && !existing.isFile())
		throw Error(`Expected a regular file at ${memoryIndex}.`);
	const configured = configure(current, value, previous, storage);
	if (!existing) {
		const links = ["- [Project practices and checks](factory.json)"];
		for (const name of ["README.md", "AGENTS.md"]) {
			if (
				lstatSync(join(current.root, name), { throwIfNoEntry: false })?.isFile()
			)
				links.push(`- [${name}](../${name})`);
		}
		writeFileSync(path, `# Project memory\n\n${links.join("\n")}\n`, {
			flag: "wx",
		});
	}
	return { ...configured, memory: memoryIndex };
}

export function required(value: unknown, label: string): string {
	if (typeof value !== "string" || !value.trim())
		throw Error(`Missing ${label}.`);
	return value.trim();
}
