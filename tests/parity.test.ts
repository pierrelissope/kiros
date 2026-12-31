import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { git } from "../src/project";

const read = (path: string) =>
	readFileSync(resolve(import.meta.dir, "..", path), "utf8");
const methods = (text: string, pattern: RegExp) =>
	[...text.matchAll(pattern)].map((match) => match[1]).sort();
const unique = (items: string[]) => [...new Set(items)].sort();

// The engine is `Kiros.call`. Every interface is a view of its method list.
const engine = unique(
	methods(read("src/core.ts"), /case "([a-z]+\.[a-zA-Z]+)"/g),
);

test("the API reference lists exactly the engine methods, in English and French", () => {
	for (const file of ["docs/api.md", "docs/fr/api.md"]) {
		const documented = unique(
			methods(read(file), /^\| `([a-z]+\.[a-zA-Z]+)` \|/gm),
		).filter((method) => !method.startsWith("web."));
		expect(documented.filter((m) => !engine.includes(m))).toEqual([]);
		expect(engine.filter((m) => !documented.includes(m))).toEqual([]);
	}
});

test("the CLI reaches every engine method", () => {
	const cli = read("src/cli.ts");
	// `kiros inbox` runs outside a project, so it calls the shared inbox that `inbox.list` wraps.
	const viaSharedInbox = ["inbox.list"];
	expect(
		engine.filter(
			(method) =>
				!viaSharedInbox.includes(method) && !cli.includes(`"${method}"`),
		),
	).toEqual([]);
});

test("the browser server only exposes engine methods and its own web methods", () => {
	const web = read("src/web.ts");
	const exposed = unique(
		methods(
			web.slice(web.indexOf("const parameters")),
			/^\t\[\s*"([a-z]+\.[a-zA-Z]+)"/gm,
		),
	);
	expect(
		exposed.filter((m) => !m.startsWith("web.") && !engine.includes(m)),
	).toEqual([]);
	for (const file of ["docs/api.md", "docs/fr/api.md"]) {
		const section = read(file).split(/^## .*(?:Browser|navigateur).*$/m)[1];
		const documented = unique(
			methods(section.split(/^## /m)[0], /^\| `([a-z]+\.[a-zA-Z]+)` \|/gm),
		);
		expect(documented).toEqual(exposed);
	}
});

test("every CLI command in the help text is documented in both languages", () => {
	const help = read("src/cli.ts").match(/const help = `([^`]+)`/)?.[1] ?? "";
	const commands = unique(
		methods(help, /^ {2}kiros (?:\[-C REPO\] )?([a-z-]+)/gm),
	);
	for (const file of ["docs", "docs/fr"]) {
		const text = [
			"cli",
			"coordination",
			"get-started",
			"examples",
			"build",
			"api",
		]
			.map((name) => read(`${file}/${name}.md`))
			.join("\n");
		expect(
			commands.filter(
				(command) => !new RegExp(`kiros ${command}\\b`).test(text),
			),
		).toEqual([]);
	}
});

test("the new CLI commands call the engine", () => {
	const root = mkdtempSync(join(tmpdir(), "kiros-parity-"));
	const entry = resolve(import.meta.dir, "../src/cli.ts");
	const cli = (...args: string[]) =>
		Bun.spawnSync([process.execPath, entry, ...args], { cwd: root });
	const out = (run: ReturnType<typeof cli>) => run.stdout.toString();
	try {
		git(root, "init", "-q", "-b", "main");
		git(root, "config", "user.name", "Tester");
		git(root, "config", "user.email", "t@localhost");
		git(root, "commit", "-qm", "base", "--allow-empty");
		expect(cli("setup", "--local").exitCode).toBe(0);
		expect(cli("add", "First", "--id", "first").exitCode).toBe(0);
		expect(
			cli("add", "Second", "report", "--id", "second", "--source", "first")
				.exitCode,
		).toBe(0);
		expect(
			out(cli("note", "second", "Slow setup", "--kind", "friction")),
		).toContain("second");
		expect(out(cli("friction"))).toContain("Slow setup");
		expect(JSON.parse(out(cli("friction", "--causes")))).toEqual([]);
		expect(cli("friction", "--unknown").exitCode).toBe(1);
		expect(out(cli("depend", "second", "--after", "first"))).toContain(
			"Waiting",
		);
		expect(cli("depend", "second", "--bogus", "x").exitCode).toBe(1);
		expect(cli("note", "second", "x", "--bogus", "y").exitCode).toBe(1);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
