import assert from "node:assert/strict";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { Kiros } from "../src/core";
import { git } from "../src/project";
import { serveWeb } from "../src/web";
import { isolateBrowserTest } from "./fixtures/isolated-path";

isolateBrowserTest(import.meta.path);

const temp = mkdtempSync(join(tmpdir(), "kiros-vertical-"));
const root = join(temp, "project");
const bin = join(temp, "bin");
const terminals = join(temp, "terminals");
for (const path of [root, bin, terminals]) mkdirSync(path);
const fixture = resolve(import.meta.dir, "fixtures/orchestration-runtime.ts");
for (const name of ["hc", "codex", "claude"])
	writeFileSync(
		join(bin, name),
		`#!/bin/sh\nexec "${process.execPath}" "${fixture}" "${name}" "$@"\n`,
		{ mode: 0o755 },
	);
process.env.PATH = `${bin}:/usr/bin:/bin`;
process.env.KIROS_HOME = join(temp, "catalog");
process.env.KIROS_SKILL_HOME = join(temp, "skill-home");
process.env.KIROS_TEST_TERMINALS = terminals;
process.env.KIROS_TEST_CLI = resolve(import.meta.dir, "../src/cli.ts");
for (const name of ["hc", "codex", "claude"])
	assert.equal(Bun.which(name, { PATH: process.env.PATH }), join(bin, name));
git(root, "init", "-q", "-b", "main");
git(root, "config", "user.name", "Operator");
git(root, "config", "user.email", "operator@localhost");
writeFileSync(join(root, "existing.txt"), "an enabled filter\n");
git(root, "add", "existing.txt");
git(root, "commit", "-qm", "Initial project");
const core = new Kiros(root);
core.call({
	method: "project.configure",
	params: { practices: { instructions: "", checks: [] }, storage: "local" },
});
const browser = await chromium.launch();
const graphRuntime =
	process.env.KIROS_TEST_GRAPH_RUNTIME === "claude" ? "claude" : "codex";
const evidence = process.argv[2] ? resolve(process.argv[2]) : null;
if (evidence) mkdirSync(evidence, { recursive: true });
let web = serveWeb(core);

function endFixtureTerminal(address: string) {
	const proc = Bun.spawnSync([join(bin, "hc"), "kill", "--json", address], {
		env: { ...process.env },
	});
	assert.equal(proc.exitCode, 0, proc.stderr.toString());
	assert.equal(JSON.parse(proc.stdout.toString()).state, "finished");
}

function checkedFiles() {
	const errors = readdirSync(terminals).filter((name) =>
		name.endsWith(".error"),
	);
	assert.equal(
		errors.length,
		0,
		errors
			.map((name) => readFileSync(join(terminals, name), "utf8"))
			.join("\n"),
	);
	return readdirSync(terminals)
		.filter((name) => name.endsWith(".json"))
		.map((name) => JSON.parse(readFileSync(join(terminals, name), "utf8")));
}

async function until<T>(
	probe: () => T,
	test: (value: T) => boolean,
	label: string,
) {
	for (let attempt = 0; attempt < 120; attempt++) {
		checkedFiles();
		const value = probe();
		if (test(value)) return value;
		await Bun.sleep(200);
	}
	throw Error(`Timed out: ${label}`);
}

try {
	const page = await browser.newPage({
		viewport: { width: 1440, height: 900 },
	});
	const pageErrors: Error[] = [];
	page.on("pageerror", (error) => pageErrors.push(error));
	const requests = () =>
		core.call({ method: "request.list" }) as {
			id: string;
			text: string;
			attachments: string[];
			requirements: string[];
			decisions: string[];
			route?: { kind: string };
			objective?: string;
			triage: { terminal?: string; authorizeWork?: number };
		}[];
	const request = (text: string) =>
		requests().find((item) => item.text.startsWith(text));
	const submit = async (text: string, runtime = "codex", auto = true) => {
		await page.goto(new URL("#home", web.address).href);
		await page
			.getByRole("button", { name: "New objective", exact: true })
			.click();
		const form = page.locator("#factoryDialog form");
		await form.getByRole("textbox", { name: "Request" }).fill(text);
		await form.getByText("Advanced options", { exact: true }).click();
		await form.getByRole("combobox", { name: "Triage runtime" }).click();
		await page
			.getByRole("option", {
				name: runtime === "claude" ? "Claude" : "Codex",
				exact: true,
			})
			.click();
		assert.equal(
			await form
				.getByLabel("Start work automatically after triage")
				.isChecked(),
			true,
		);
		if (!auto)
			await form.getByLabel("Start work automatically after triage").uncheck();
		if (text.includes("initiative") || runtime === "claude") {
			await form.locator('input[type="file"]').setInputFiles({
				name: "spec.md",
				mimeType: "text/plain",
				buffer: Buffer.from(
					"# Private fixture specification\nPreserve the current behavior.\n",
				),
			});
		}

		await form.getByRole("button", { name: "Create objective" }).click();
		await page.waitForURL("**/#request/*");
		await page.getByRole("main").getByRole("heading", { level: 1 }).waitFor();
		const item = requests().find((request) => request.text.startsWith(text));
		assert.ok(item);
		assert.equal(new URL(page.url()).hash, `#request/${item.id}`);
		assert.equal(await page.locator('#view textarea[name="text"]').count(), 0);
	};
	assert.deepEqual(requests(), []);
	await page.setViewportSize({ width: 390, height: 844 });
	await submit("Is the existing filter available?", "claude");
	const existing = await until(
		() => request("Is the existing filter available?"),
		(item) => item?.route?.kind === "available",
		"Claude triage",
	);
	assert.deepEqual(existing?.attachments, []);
	assert.deepEqual(existing?.requirements, []);
	assert.deepEqual(existing?.decisions, []);
	assert.match(existing?.text ?? "", /\[attachment:[a-f0-9-]+\]/);
	assert.equal(existing?.triage.authorizeWork, 1);
	await page
		.getByText("Open existing.txt and read an enabled filter.", {
			exact: false,
		})
		.waitFor();
	assert.ok(
		await page
			.locator("#view")
			.evaluate((el) => el.scrollWidth <= el.clientWidth),
	);
	if (evidence)
		await page.screenshot({
			path: join(evidence, "mobile-request.png"),
			animations: "disabled",
		});
	await page.reload();
	await page
		.getByRole("heading", {
			name: "Is the existing filter available?",
			exact: true,
		})
		.waitFor();
	await page.setViewportSize({ width: 1440, height: 900 });
	assert.ok(
		checkedFiles().some(
			(term) =>
				term.argv[0] === join(bin, "claude") &&
				term.argv.at(-1).includes("kiros playbook kiros-triage"),
		),
	);

	for (const auto of [true, false]) {
		const text = `Simple owner fixture ${auto ? "automatic" : "manual"}`;
		await submit(text, "codex", auto);
		const item = await until(
			() => request(text),
			(value) => !!value?.objective,
			"simple admission",
		);
		assert.ok(item);
		const id = item?.objective;
		const read = () =>
			core.call({ method: "objective.get", params: { id } }) as {
				owner: unknown;
				intent: string;
				status: string;
			};
		if (auto)
			await until(
				read,
				(value) => !!value.owner,
				"single-objective automatic launch",
			);
		else {
			assert.equal(read().status, "queued");
			assert.equal(read().owner, null);
		}
		assert.match(read().intent, /Requirement: Preserve the label/);
		await page.locator("#objective-body").waitFor();
		assert.equal(new URL(page.url()).hash, `#request/${item.id}`);
		await page
			.getByRole("main")
			.getByRole("heading", { level: 1, name: text })
			.waitFor();
		await page.goto(new URL("#all", web.address).href);
		assert.equal(
			await page
				.locator("#rows")
				.getByRole("link", { name: new RegExp(text) })
				.count(),
			1,
		);
	}

	await submit("Please prototype the existing filter");
	await until(
		() => request("Please prototype the existing filter"),
		(item) => item?.route?.kind === "prototype",
		"prototype route",
	);
	await page
		.getByText("Can the existing control be demonstrated?", { exact: false })
		.waitFor();
	writeFileSync(join(terminals, "allow-prototype"), "continue");
	await until(
		() => request("Please prototype the existing filter"),
		(item) => item?.route?.kind === "available",
		"prototype re-entry",
	);

	await submit("A product decision about report visibility");
	await until(
		() => request("A product decision about report visibility"),
		(item) => item?.route?.kind === "decision",
		"decision route",
	);
	await page.getByRole("link", { name: "Open inbox to answer" }).click();
	await page.getByRole("button", { name: "Choose an option" }).click();
	await page.getByRole("combobox", { name: "Answer" }).click();
	await page.getByRole("option", { name: "Owners" }).click();
	await page.locator('#factoryDialog input[type="file"]').setInputFiles({
		name: "spec.md",
		mimeType: "text/plain",
		buffer: Buffer.from(
			"# Private fixture specification\nPreserve the current behavior.\n",
		),
	});
	await page.getByRole("button", { name: "Resolve decision" }).click();
	await until(
		() => request("A product decision about report visibility"),
		(item) => item?.route?.kind === "available",
		"re-entry after decision",
	);

	await submit("An initiative to deliver a design, API and dashboard");
	const intake = await until(
		() => request("An initiative to deliver a design, API and dashboard"),
		(item) => item?.route?.kind === "initiative",
		"initiative proposal",
	);
	assert.ok(intake);
	const initiative = () =>
		core.call({ method: "initiative.get", params: { id: intake.id } }) as {
			coordinator?: { terminal: string };
			members: {
				id: string;
				key: string;
				status: string;
				owner?: { address: string };
				results: { number: number; head: string }[];
			}[];
			qa: {
				closed: boolean;
				history: { acceptance: { observed: string }[] }[];
			};
		};
	const requestHash = `#request/${intake.id}`;

	await page.locator("#sub-objectives").waitFor();
	if (evidence) {
		await page.evaluate(() => document.fonts.ready.then(() => undefined));
		await page.screenshot({
			path: join(evidence, "after-request.png"),
			animations: "disabled",
		});
	}
	await page.goto(new URL("#home", web.address).href);
	await page.locator('#status-views a[href="#decision"]').click();
	const proposal = page.locator("#rows").getByRole("link", {
		name: /Fixture dashboard initiative.*Plan awaiting approval/,
	});
	await proposal.waitFor();
	assert.equal(await proposal.getAttribute("href"), requestHash);
	await proposal.press("Enter");
	await page
		.getByRole("heading", { name: "Fixture dashboard initiative" })
		.waitFor();
	await page
		.getByText("Awaiting approval · Revision 1", { exact: false })
		.waitFor();
	await page
		.getByRole("main")
		.getByText("An initiative to deliver a design, API and dashboard", {
			exact: false,
		})
		.first()
		.waitFor();
	assert.equal(new URL(page.url()).hash, requestHash);
	await page.goto(new URL(`#initiative/${intake.id}`, web.address).href);
	await page
		.getByRole("heading", { name: "Fixture dashboard initiative" })
		.waitFor();
	if (evidence)
		await page.screenshot({
			path: join(evidence, "after-plan.png"),
			animations: "disabled",
		});

	await page
		.getByText("grep -qx green design.txt", { exact: true })
		.first()
		.waitFor();
	assert.equal(initiative().members.length, 0);
	const qaAuthorize = page.getByLabel(
		"Authorize these exact target QA commands",
		{ exact: false },
	);
	assert.equal(await qaAuthorize.isChecked(), false);
	assert.equal(
		await page
			.getByLabel("Authorize owners and corrections", { exact: false })
			.isChecked(),
		false,
	);
	assert.equal(
		await page
			.getByLabel("Authorize independent reviewer launches", { exact: false })
			.isChecked(),
		false,
	);
	if (evidence) {
		await page
			.getByRole("group", { name: "Target QA authorization" })
			.scrollIntoViewIfNeeded();
		await page.screenshot({
			path: join(evidence, "authorization.png"),
			animations: "disabled",
		});
	}
	await page.locator("#plan-runtime > summary").click();
	await page
		.getByRole("combobox", { name: "Coordinator runtime" })
		.selectOption(graphRuntime);
	await page
		.getByLabel("Approval evidence")
		.fill("Approved the exact displayed workflow.");
	await page
		.getByLabel("Authorize owners and corrections", { exact: false })
		.check();
	await page
		.getByLabel("Authorize independent reviewer launches", { exact: false })
		.check();
	await page
		.getByLabel("Authorize these exact target QA commands", { exact: false })
		.check();
	await page
		.getByRole("button", { name: "Approve revision 1 and start coordinator" })
		.click();
	const members = () => initiative().members;
	const design = () => members().find((member) => member.key === "design");
	const apiMember = () => members().find((member) => member.key === "api");
	const dashboard = () =>
		members().find((member) => member.key === "dashboard");
	const rounds = (id?: string) =>
		id
			? (core.call({ method: "review.list", params: { id } }) as {
					verdict: string | null;
					reviewer: string;
					evidence: string;
				}[])
			: [];
	const corrected = await until(
		design,
		(member) =>
			member?.results.length === 2 && rounds(member.id)[0]?.verdict === "pass",
		"automatic correction and independent re-review",
	);
	assert.ok(corrected);
	const independent = rounds(corrected.id);
	assert.deepEqual(
		independent.map((round) => round.verdict),
		["pass", "changes"],
	);
	assert.notEqual(independent[0].reviewer, independent[1].reviewer);
	assert.ok(
		independent.every((round) => round.reviewer !== corrected.owner?.address),
	);
	assert.equal(dashboard()?.owner ?? null, null);
	if (evidence)
		await page.screenshot({ path: join(evidence, "acceptance-gate.png") });

	// Losing the coordinator must not create another author or bypass the pending approval.
	const firstCoordinator = initiative().coordinator?.terminal;
	assert.ok(firstCoordinator);
	endFixtureTerminal(firstCoordinator);
	web.server.stop(true);
	web = serveWeb(core);
	await page.goto(new URL(`#initiative/${intake.id}`, web.address).href);
	if (
		await page
			.locator("#plan-controls > summary")
			.evaluate((el) => !el.parentElement?.hasAttribute("open"))
	)
		await page.locator("#plan-controls > summary").click();
	await page
		.getByRole("button", { name: "Start or resume coordinator" })
		.click();
	await until(
		initiative,
		(current) =>
			!!current.coordinator?.terminal &&
			current.coordinator.terminal !== firstCoordinator,
		"coordinator resumed",
	);
	assert.equal(design()?.owner?.address, corrected.owner?.address);
	assert.equal(dashboard()?.owner ?? null, null);

	await page.getByRole("link", { name: "Fixture design" }).first().click();
	await page.getByRole("button", { name: "Mark as done" }).click();
	await page
		.locator("#form")
		.getByRole("button", { name: "Mark as done" })
		.click();
	await until(
		dashboard,
		(member) => !!member && rounds(member.id)[0]?.verdict === "pass",
		"dashboard unblocked and reviewed",
	);
	assert.equal(design()?.status, "done");
	assert.equal(rounds(apiMember()?.id)[0]?.verdict, "pass");
	for (const member of members())
		git(root, "merge", "--no-edit", member.results.at(-1)?.head ?? "");
	const completed = await until(
		initiative,
		(current) => current.qa.closed,
		"target commit and approved acceptance scenarios",
	);
	assert.ok(
		completed.qa.history[0].acceptance.some(
			(scenario) => scenario.observed === "combined-ready",
		),
	);
	await page.goto(new URL(`#initiative/${intake.id}`, web.address).href);
	await page.getByText("Verified on target", { exact: true }).waitFor();
	if (evidence)
		await page.screenshot({ path: join(evidence, "target-verified.png") });
	let genuinelyFailed = false;
	await page.route("**/api", async (route) => {
		if (route.request().postDataJSON().method !== "initiative.get")
			return route.continue();
		const response = await route.fetch();
		const json = await response.json();
		const run = json.qa.history[0];
		json.qa.closed = false;
		run.passed = false;
		run.checks = [
			{ command: "prepare-test-data", passed: false, prerequisiteFailed: true },
			{
				command: "check-dashboard",
				passed: false,
				blockedBy: "prepare-test-data",
			},
		];
		run.acceptance = run.acceptance.map((entry: object, index: number) => ({
			...entry,
			passed: false,
			observed: "",
			blockedBy:
				genuinelyFailed && index === 0 ? undefined : "prepare-test-data",
		}));
		await route.fulfill({ response, json });
	});
	await page.reload();
	await page
		.getByText("Not run. Blocked by", { exact: false })
		.first()
		.waitFor();
	assert.equal(
		await page
			.getByRole("button", { name: "Request and start target correction" })
			.count(),
		0,
	);
	await page.getByText("Checks and output", { exact: true }).click();
	await page
		.getByText("check-dashboard · Not run. Blocked by prepare-test-data.", {
			exact: true,
		})
		.waitFor();
	if (evidence)
		await page.screenshot({
			path: join(evidence, "qa-blocked.png"),
			animations: "disabled",
		});
	genuinelyFailed = true;
	await page.reload();
	await page
		.getByRole("button", { name: "Request and start target correction" })
		.waitFor();
	await page.unroute("**/api");
	await page.reload();
	await page.getByText("Verified on target", { exact: true }).waitFor();
	await page.getByText("Revise proposal", { exact: true }).click();
	await page.getByLabel("Objective title").fill("Revised dashboard delivery");
	await page
		.getByRole("button", { name: "Save new proposal revision" })
		.click();
	await page
		.getByRole("heading", { name: "Revised dashboard delivery" })
		.waitFor();
	await page
		.getByText("Awaiting approval · Revision 2", { exact: false })
		.waitFor();
	assert.equal(
		await page
			.getByLabel("Authorize owners and corrections", { exact: false })
			.isChecked(),
		false,
	);
	assert.equal(
		await page
			.getByLabel("Authorize independent reviewer launches", { exact: false })
			.isChecked(),
		false,
	);
	assert.equal(
		await page
			.getByLabel("Authorize these exact target QA commands", { exact: false })
			.isChecked(),
		false,
	);
	await page.getByText("Plan revision history", { exact: true }).click();
	await page.getByText("Revision 1 · Approved", { exact: true }).waitFor();
	assert.deepEqual(pageErrors, []);
	assert.ok(
		checkedFiles().filter((term) =>
			term.argv.at(-1).includes("kiros playbook kiros-review"),
		).length >= 4,
	);
	for (const role of ["kiros-coordinator", "kiros-review"]) {
		assert.ok(
			checkedFiles().some(
				(term) =>
					term.argv[0] === join(bin, graphRuntime) &&
					term.argv.at(-1).includes(`kiros playbook ${role}`),
			),
		);
	}
	console.log(
		"Browser verified raw Claude/Codex triage, prototype and decision re-entry, exact graph and QA approval, owner launch, blocking verdict and automatic correction, independent re-review, coordinator restart, human acceptance and target QA. Herdr and provider boundaries were scripted.",
	);
} catch (error) {
	console.error(
		JSON.stringify({
			requests: core.call({ method: "request.list" }),
			dispatch: core.call({ method: "dispatch.status" }),
			terminals: readdirSync(terminals),
		}),
	);
	throw error;
} finally {
	for (const name of readdirSync(terminals).filter((item) =>
		item.endsWith(".json"),
	)) {
		const row = JSON.parse(readFileSync(join(terminals, name), "utf8"));
		if (row.state === "live") endFixtureTerminal(row.address);
	}
	await browser.close();
	web.server.stop(true);
	core.close();
	rmSync(temp, { force: true, recursive: true });
}
