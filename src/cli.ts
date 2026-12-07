#!/usr/bin/env bun
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import skill from "../skills/kiros/SKILL.md" with { type: "text" };
import { Kiros, type Request } from "./core";
import type { Practices } from "./project";
import { markdown, type Review } from "./review";
import { serve } from "./server";

const help = `Kiros · a local software factory

  kiros setup                   Configure project practices
  kiros add "objective" [patch|pr|report]
  kiros list                    List objectives
  kiros start ID                Get the objective checkout and practices
  kiros show ID                 Read state, notes and result versions
  kiros finish ID FILE          Verify the committed work and save Markdown
  kiros review ID               Read the review artifact or report
  kiros patch ID                Write the verified patch to stdout
  kiros publish ID              Open or update the requested GitHub draft PR
  kiros api                     Read one JSON request from stdin
  kiros serve                   Serve the same API on a local Unix socket
  kiros install-skills          Enable the skill for Codex and Claude Code`;

function installSkills() {
	const files = [".agents", ".claude"].map((dir) =>
		join(
			process.env.KIROS_SKILL_HOME ?? homedir(),
			dir,
			"skills",
			"kiros",
			"SKILL.md",
		),
	);
	const digest = (value: string) =>
		new Bun.CryptoHasher("sha256").update(value).digest("hex");
	for (const file of files) {
		const marker = join(dirname(file), ".kiros-installed");
		if (existsSync(file)) {
			const current = readFileSync(file, "utf8");
			if (
				current !== skill &&
				(!existsSync(marker) ||
					readFileSync(marker, "utf8") !== digest(current))
			)
				throw Error(`Existing skill contains custom changes: ${file}`);
		}
	}
	for (const file of files) {
		mkdirSync(dirname(file), { recursive: true });
		const marker = join(dirname(file), ".kiros-installed");
		writeFileSync(file, skill);
		writeFileSync(marker, digest(skill));
		console.log(file);
	}
}

async function setup(core: Kiros) {
	const { root, practices } = core.call({ method: "project.inspect" }) as {
		root: string;
		practices: Practices;
	};
	console.log(`Configure Kiros for ${root}`);
	const input = createInterface({
		input: process.stdin,
		output: process.stdout,
	});
	try {
		async function ask(label: string, value: string) {
			return (
				(await input.question(`${label} [${value || "none"}] `)).trim() || value
			);
		}
		const delivery = await ask(
			"Default delivery (patch, pr, report)",
			practices.delivery,
		);
		console.log(`Current checks: ${practices.checks.join(", ") || "none"}`);
		const action = await ask("Checks (keep, replace, clear)", "keep");
		let checks = practices.checks;
		if (action === "clear") checks = [];
		else if (action === "replace") {
			checks = [];
			for (;;) {
				const check = (
					await input.question("Check command (Enter to finish): ")
				).trim();
				if (!check) break;
				checks.push(check);
			}
		} else if (action !== "keep") throw Error("Choose keep, replace or clear.");
		const instructions = await ask(
			"Working practices or playbook path",
			practices.instructions,
		);
		const proposed = { delivery, checks, instructions };
		console.log(
			`Delivery: ${delivery}\nChecks: ${checks.join(", ") || "none"}\nPractices: ${instructions}`,
		);
		if (
			(await ask("Save .kiros/factory.json? (y/n)", "y")).toLowerCase() === "y"
		) {
			core.call({
				method: "project.configure",
				params: { practices: proposed, previous: practices },
			});
			console.log("Ready. Ask your agent to use Kiros in this repository.");
		}
	} finally {
		input.close();
	}
}

async function main() {
	const [cmd, ...args] = process.argv.slice(2);
	if (cmd === "install-skills") return installSkills();
	if (cmd === "--help" || cmd === "help" || cmd === "-h") {
		console.log(help);
		return;
	}
	if (cmd === "--version") {
		console.log("3.0.0-alpha.1");
		return;
	}
	const core = new Kiros(process.cwd());
	try {
		if (cmd === "setup" || !cmd) {
			if (!process.stdin.isTTY) {
				console.log(help);
				if (cmd)
					throw Error(
						"Use project.configure through kiros api for scripted setup.",
					);
				return;
			}
			if (
				!cmd &&
				(core.call({ method: "project.inspect" }) as { configured: boolean })
					.configured
			) {
				console.log(help);
				return;
			}
			await setup(core);
			return;
		}
		if (cmd === "serve") {
			const { server, unix } = serve(core);
			console.log(unix);
			await new Promise<void>((resolve) => {
				const stop = () => {
					server.stop(true);
					resolve();
				};
				process.once("SIGINT", stop);
				process.once("SIGTERM", stop);
			});
			return;
		}
		const id = args[0];
		let request: Request;
		switch (cmd) {
			case "api":
				request = JSON.parse(await Bun.stdin.text());
				break;
			case "add":
				request = {
					method: "objective.add",
					params: { intent: id, delivery: args[1] },
				};
				break;
			case "list":
				request = { method: "objective.list" };
				break;
			case "show":
				request = { method: "objective.get", params: { id } };
				break;
			case "start":
				request = { method: "objective.start", params: { id } };
				break;
			case "finish":
				if (!args[1]) throw Error("Usage: kiros finish ID FILE");
				request = {
					method: "objective.finish",
					params: { id, body: readFileSync(args[1], "utf8") },
				};
				break;
			case "review":
			case "patch":
				request = { method: "result.get", params: { id } };
				break;
			case "publish":
				request = { method: "result.publish", params: { id } };
				break;
			default:
				throw Error(help);
		}
		const result = core.call(request);
		if (cmd === "review") process.stdout.write(markdown(result as Review));
		else if (cmd === "patch") {
			const { patch, patchEncoding } = result as Review;
			process.stdout.write(Buffer.from(patch, patchEncoding));
		} else if (cmd === "list") {
			const rows = result as { id: string; status: string; intent: string }[];
			console.log(
				rows.map((r) => `${r.id}  ${r.status}  ${r.intent}`).join("\n") ||
					"No objectives yet.",
			);
		} else if (cmd === "finish") {
			const review = result as Review;
			console.log(
				"Saved result " +
					review.number +
					" for " +
					id +
					". Run kiros review " +
					id,
			);
			if (review.checks.some((c) => !c.passed)) process.exitCode = 1;
		} else if (cmd === "api") console.log(JSON.stringify(result));
		else if (cmd === "publish") console.log((result as { url: string }).url);
		else {
			const row = result as {
				id: string;
				intent: string;
				delivery: string;
				status: string;
				workspace: string | null;
				practices: Practices | null;
				notes: { kind: string; text: string }[];
				results: { number: number }[];
			};
			console.log(`${row.id}  ${row.status}  ${row.intent}
Delivery: ${row.delivery}`);
			if (row.workspace) console.log(`Checkout: ${row.workspace}`);
			if (row.practices)
				console.log(`Practices: ${row.practices.instructions}
Checks: ${row.practices.checks.join(", ") || "none"}`);
			for (const note of row.notes) console.log(`${note.kind}: ${note.text}`);
			if (row.results.length)
				console.log(
					`Results: ${row.results.map((r) => r.number).join(", ")}. Run kiros review ${row.id}`,
				);
			if (cmd === "add") console.log(`Start with kiros start ${row.id}`);
		}
	} finally {
		core.close();
	}
}
main().catch((error) => {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
});
