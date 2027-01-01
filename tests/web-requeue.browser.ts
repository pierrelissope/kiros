import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withCompiledWeb } from "./fixtures/compiled-web";
import { isolateBrowserTest } from "./fixtures/isolated-path";

isolateBrowserTest(import.meta.path);
const bin = mkdtempSync(join(tmpdir(), "kiros-requeue-"));
const registry = join(bin, "terminal.json");
process.env.PATH = `${bin}:${process.env.PATH}`;
writeFileSync(join(bin, "codex"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
writeFileSync(
	join(bin, "hc"),
	`#!${process.execPath}
const [command,...args] = process.argv.slice(2);
const file = Bun.file(${JSON.stringify(registry)});
if(command === "run"){
	const token = args[args.indexOf("--label")+1].split("=")[1];
	await Bun.write(file,JSON.stringify({address:"t1",state:"live",labels:{"kiros-owner":token},argv:["codex"]}));
}
if(!await file.exists()){
	console.error(JSON.stringify({error:{kind:"not_found"}}));
	process.exit(1);
}
const terminal = await file.json();
console.log(JSON.stringify(command==="ls"?{terminals:[terminal]}:terminal));
`,
	{ mode: 0o755 },
);
try {
	await withCompiledWeb(
		async (browser, address) => {
			const page = await browser.newPage({ reducedMotion: "reduce" });
			page.setDefaultTimeout(5000);
			await page.goto(new URL("react#all", address).href);
			const row = page
				.locator("#rows")
				.getByRole("link", { name: /Review release notes/ });
			const menu = async (name: RegExp) => {
				await row.click({ button: "right" });
				await page.getByRole("menuitem", { name }).click();
			};
			const submit = page.locator("#ok");
			const reason = page.getByLabel("Reason", { exact: true });
			const status = async () =>
				page.evaluate(async () => {
					const response = await fetch("api", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({
							method: "objective.get",
							params: { id: "release" },
						}),
					});
					return response.json();
				});
			const copy = page
				.locator("#rows")
				.getByRole("link", { name: /Check copy/ });
			await copy.press("Shift+F10");
			await page.getByRole("menuitem", { name: "Mark as done" }).click();
			assert.match(
				(await page.locator("#description").textContent()) ?? "",
				/Check copy.*review 1/,
			);
			await submit.click();
			await page
				.getByText("Objective marked as done.", { exact: true })
				.waitFor();
			await copy.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Delete objective" }).waitFor();
			assert.equal(
				await page.getByRole("menuitem", { name: "Requeue" }).count(),
				0,
			);
			await page.keyboard.press("Escape");
			await menu(/Stop objective/);
			await submit.click();
			await page.getByText("Objective stopped.", { exact: true }).waitFor();
			await menu(/Requeue/);
			await submit.click();
			assert.equal((await status()).status, "stopped");
			await reason.fill("Stopped the wrong objective");
			await submit.click();
			await page.getByText(/Objective queued. No agent launched/).waitFor();
			assert.equal(await Bun.file(registry).exists(), false);
			await menu(/Launch agent/);
			await submit.click();
			await page.getByText("Session open.", { exact: true }).waitFor();
			await menu(/Requeue/);
			await reason.fill("Agent left the session");
			await submit.click();
			await page.locator("#formError").waitFor();
			assert.equal((await status()).status, "active");
			const terminal = await Bun.file(registry).json();
			await Bun.write(
				registry,
				JSON.stringify({ ...terminal, state: "finished" }),
			);
			if (process.env.KIROS_SCREENSHOTS)
				await page.screenshot({
					path: join(process.env.KIROS_SCREENSHOTS, "requeue.png"),
				});
			await submit.click();
			await page.getByText(/Objective queued. No agent launched/).waitFor();
			const queued = await status();
			assert.equal(queued.status, "queued");
			assert.equal(queued.owner, null);
			assert.match(queued.notes.at(-1).text, /Agent left the session/);
			assert.equal((await Bun.file(registry).json()).state, "finished");
		},
		{
			build: true,
			setup: [
				{
					method: "project.configure",
					params: {
						practices: { instructions: "", checks: [] },
						storage: "local",
					},
				},
				{
					method: "objective.add",
					params: { id: "copy", intent: "Check copy" },
				},
				{ method: "objective.start", params: { id: "copy" } },
				{
					method: "objective.finish",
					params: { id: "copy", body: "Checked the copy." },
				},
			],
		},
	);
} finally {
	rmSync(bin, { recursive: true, force: true });
}
