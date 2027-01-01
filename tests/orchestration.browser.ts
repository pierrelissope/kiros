import { Database } from "bun:sqlite";
import assert from "node:assert/strict";
import {
	mkdirSync,
	mkdtempSync,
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

const temp = mkdtempSync(join(tmpdir(), "kiros-orchestration-browser-"));
const root = join(temp, "project");
const bin = join(temp, "bin");
const evidence = process.argv[2] ? resolve(process.argv[2]) : null;
const png = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aLuoAAAAASUVORK5CYII=",
	"base64",
);
mkdirSync(root);
mkdirSync(bin);
if (evidence) mkdirSync(evidence, { recursive: true });
process.env.KIROS_HOME = join(temp, "catalog");
process.env.PATH = `${bin}:${process.env.PATH}`;
writeFileSync(
	join(bin, "codex"),
	`#!${process.execPath}
import { readFileSync } from "node:fs";
const input = await Bun.stdin.text();
const image = process.argv.indexOf("--image");
if (input.includes("Should I hold this decision?") && image > 0) {
  const path = process.argv[image + 1];
  if (readFileSync(path).toString("base64") !== "${png.toString("base64")}" || !input.includes(path.split("/").at(-2))) process.exit(1);
}
if (!process.argv.includes("--ephemeral") || !process.argv.includes("read-only") || !input.includes("Should I hold this decision?")) process.exit(1);
if (input.includes("Sort only the following operator notes")) {
 console.log(JSON.stringify({ answered: "", changes: "Fix focus.", later: "Consider shortcuts." }));
} else console.log("Keep the delivery decision open while we discuss the evidence.");
`,
	{ mode: 0o755 },
);
writeFileSync(
	join(bin, "hc"),
	`#!${process.execPath}
const [command] = process.argv.slice(2);
if (command === "get") console.log(JSON.stringify({ address: "tfixture", state: "live", labels: { "kiros-owner": "fixture-owner" }, argv: ["codex"], status: { state: "done" } }));
else if (command === "send") console.log(JSON.stringify({ turn: 1 }));
else { console.error(JSON.stringify({ error: { kind: "not_found" } })); process.exit(1); }
`,
	{ mode: 0o755 },
);
git(root, "init", "-q", "-b", "main");
git(root, "config", "user.name", "Operator");
git(root, "config", "user.email", "operator@localhost");
git(root, "commit", "--allow-empty", "-qm", "Initial commit");
const core = new Kiros(root);
const { address, server } = serveWeb(core);
const browser = await chromium.launch();

try {
	const call = (method: string, params = {}) => core.call({ method, params });
	const id = "release";
	const requestId = "dashboard-request";
	call("project.configure", {
		practices: { instructions: "", checks: [] },
		storage: "local",
	});
	call("request.submit", {
		id: requestId,
		text: "Build a dashboard with approved components.",
	});
	call("request.route", {
		id: requestId,
		revision: 0,
		route: {
			kind: "initiative",
			proposal: "Dashboard release",
			rationale: "Approve design and integrate API before dashboard starts.",
			evidence: ["Independent owners can work on design and API."],
		},
	});
	call("initiative.propose", {
		id,
		request: requestId,
		requestRevision: 1,
		revision: 0,
		graph: {
			title: "Dashboard release",
			coordinator: "Release owner",
			target: "main",
			members: [
				{
					key: "design",
					intent: "Approve design components",
					acceptance: "Operator accepts accessible components.",
				},
				{
					key: "api",
					intent: "Integrate the dashboard API",
					acceptance: "Endpoint is on main.",
				},
				{
					key: "dashboard",
					intent: "Build the dashboard",
					acceptance: "Dashboard combines design and API.",
					waitsFor: [
						{ id: "design", when: "done" },
						{ id: "api", when: "integrated" },
					],
				},
			],
		},
	});
	const initiative = call("initiative.approve", {
		id,
		revision: 1,
		evidence: "Approved responsibilities and dependencies.",
	}) as {
		revisions: { assignments: { key: string; objective: string }[] }[];
	};
	const design = initiative.revisions[0].assignments.find(
		(entry) => entry.key === "design",
	);
	assert.ok(design);
	const objectiveId = design.objective;
	const objective = { id: objectiveId };
	call("objective.start", objective);
	const template = readFileSync(
		resolve(
			import.meta.dir,
			"../skills/kiros-feature-review/review-template.html",
		),
		"utf8",
	);
	const html = template.replace(
		/<main>[\s\S]*?<\/main>/,
		"<main><h1>Review the design components</h1><p>Verified keyboard focus in this fixture.</p></main>",
	);
	const first = call("objective.finish", {
		...objective,
		body: "Design components",
		html,
		deliverables: ["artifact"],
	}) as { number: number };
	const db = new Database(join(core.state, "core.sqlite3"));
	db.prepare(
		"INSERT INTO owners(objective,token,runtime,address,checkpoint,attempted) VALUES(?, 'fixture-owner', 'codex', 'tfixture', '', 1)",
	).run(objectiveId);
	db.exec(
		"INSERT INTO owner_sessions VALUES('fixture-owner','fixture-session')",
	);
	db.close();
	const decision = call("decision.ask", {
		...objective,
		text: "Approve the candidate?",
		options: ["A", "B"],
		evidence: "Keyboard test was observed.",
	}) as { ref: string; revision: number };

	const page = await browser.newPage({
		viewport: { width: 1440, height: 900 },
		acceptDownloads: true,
	});
	const errors: Error[] = [];
	page.on("pageerror", (error) => errors.push(error));
	await page.goto(address);
	const ask = async (withFile: boolean) => {
		const dialog = page.getByRole("dialog");
		await dialog.getByRole("textbox").fill("Should I hold this decision?");
		if (withFile)
			await dialog.locator('input[type="file"]').setInputFiles({
				name: "evidence.png",
				mimeType: "image/png",
				buffer: png,
			});
		await dialog.getByRole("button", { name: "Ask", exact: true }).click();
		const reply = dialog.getByText(
			"Keep the delivery decision open while we discuss the evidence.",
		);
		await reply.or(dialog.getByRole("alert")).waitFor();
		assert.ok(
			await reply.isVisible(),
			(await page.locator("#formError").textContent()) ?? "",
		);
		if (withFile)
			await dialog.getByRole("img", { name: "evidence.png" }).waitFor();
		await dialog.getByRole("button", { name: "Close" }).click();
	};
	await page.goto(new URL("#inbox", address).href);
	await page.getByRole("button", { name: "Ask Question" }).click();
	await ask(false);
	await page.goto(new URL("#initiatives", address).href);
	await page
		.getByRole("heading", { name: "Objectives", exact: true })
		.waitFor();
	const rows = page.locator("#rows");
	const parent = rows.getByRole("link", { name: /Dashboard release/ });
	await parent.waitFor();
	assert.equal(await rows.getByRole("link").count(), 1);
	const toggle = rows.getByRole("button", {
		name: "Sub-objectives of Dashboard release",
	});
	await parent.press("ArrowRight");
	assert.equal(await toggle.getAttribute("aria-expanded"), "true");
	await parent.press("ArrowLeft");
	assert.equal(await toggle.getAttribute("aria-expanded"), "false");
	await toggle.press("Enter");
	const parts = rows.getByRole("group", {
		name: "Dashboard release",
		exact: true,
	});
	assert.equal(await parts.getByRole("link").count(), 3);
	await parts
		.getByRole("link", {
			name: /Build the dashboard.*Waiting for.*Approve design components/,
		})
		.waitFor();
	await parts
		.getByRole("link", {
			name: /^Approve design components.*Approve the candidate/,
		})
		.click();
	await page.getByText("Worker sessions", { exact: true }).click();
	await page.locator('[data-action="ask-worker"]').click();
	await ask(true);
	await page
		.getByRole("main")
		.getByRole("link", { name: "Dashboard release", exact: true })
		.click();
	assert.equal(new URL(page.url()).hash, "#request/dashboard-request");
	await page
		.getByRole("main")
		.getByText("Build a dashboard with approved components.", { exact: true })
		.waitFor();
	await page
		.getByRole("main")
		.getByRole("link", { name: "Objectives", exact: true })
		.click();
	await parts.waitFor();
	if (evidence) await page.screenshot({ path: join(evidence, "tree.png") });
	await toggle.press("Space");
	assert.equal(await parts.isVisible(), false);
	const query = page.getByRole("searchbox", { name: "Filter objectives" });
	await query.fill("Integrate the dashboard API");
	await parts.waitFor();
	await query.clear();
	await parts.waitFor({ state: "hidden" });
	await page.locator('#status-views [href="#waiting"]').click();
	await parts.waitFor();
	assert.equal(await parts.getByRole("link").count(), 1);
	await parts
		.getByRole("link", { name: /Build the dashboard.*Waiting for/ })
		.waitFor();
	await page.locator('#status-views [href="#all"]').click();
	await parts.waitFor({ state: "hidden" });
	await page.setViewportSize({ width: 390, height: 844 });
	await toggle.click();
	assert.ok(await rows.evaluate((el) => el.scrollWidth <= el.clientWidth));
	if (evidence)
		await page.screenshot({ path: join(evidence, "tree-mobile.png") });
	await page.setViewportSize({ width: 1440, height: 900 });
	await parent.click();
	await page.getByRole("heading", { name: "Dashboard release" }).waitFor();
	assert.equal(new URL(page.url()).hash, "#request/dashboard-request");
	await page
		.getByText("to be integrated into main", { exact: false })
		.first()
		.waitFor();
	await page.getByRole("button", { name: "Open Plan controls" }).click();
	await page
		.getByRole("button", { name: "Start or resume coordinator" })
		.waitFor();
	await page.goto(new URL("#initiative/release", address).href);
	await page.getByRole("heading", { name: "Dashboard release" }).waitFor();
	const children = page.locator("#sub-objectives");
	await children
		.getByText(
			/Waiting for Approve design components to be accepted · decision pending/,
		)
		.waitFor();
	await children
		.getByText(/Authorize owner launches in Plan controls/)
		.waitFor();
	if (evidence)
		await page.screenshot({ path: join(evidence, "initiative.png") });
	await children
		.getByRole("link", { name: "Build the dashboard", exact: true })
		.click();
	const child = page.locator(".detailHead");
	await child
		.getByText(
			/Waiting for Approve design components \(acceptance · decision pending\)/,
		)
		.waitFor();
	await child
		.getByText(
			/Integrate the dashboard API \(integration · no passing result\)/,
		)
		.waitFor();
	await child
		.getByRole("link", { name: "Check launch permissions in the plan" })
		.waitFor();
	if (evidence) await page.screenshot({ path: join(evidence, "waiting.png") });
	await child
		.getByRole("link", { name: "Dashboard release", exact: true })
		.click();
	await page
		.getByRole("link", { name: "Approve design components", exact: true })
		.click();
	await page.getByRole("link", { name: "Read with feedback" }).click();
	const artifact = page.frameLocator("#artifact");
	const citePassage = async () => {
		const passage = artifact.getByText(
			"Verified keyboard focus in this fixture.",
			{ exact: true },
		);
		await passage.evaluate((el) => {
			const range = document.createRange();
			range.selectNodeContents(el);
			const selection = window.getSelection();
			selection?.removeAllRanges();
			selection?.addRange(range);
		});
		await artifact.locator(".report-comment").click();
	};
	await artifact
		.getByRole("heading", { name: "Review the design components" })
		.waitFor();
	assert.equal((await page.locator("#artifact").boundingBox())?.width, 1440);
	if (evidence) await page.screenshot({ path: join(evidence, "reader.png") });
	await page.setViewportSize({ width: 1280, height: 820 });
	await page.getByRole("button", { name: "Ask privately" }).click();
	const reportBox = await page.locator("#artifact").boundingBox();
	const panelBox = await page.locator("#reader-panel").boundingBox();
	assert.ok(reportBox && panelBox);
	assert.ok(
		reportBox.x + reportBox.width <= panelBox.x,
		"Desktop report and panel never overlap",
	);
	await page.keyboard.press("Escape");
	assert.equal(await page.locator("#reader-panel").isVisible(), false);
	assert.ok(
		await page
			.getByRole("button", { name: "Ask privately" })
			.evaluate((el) => el === document.activeElement),
	);
	await page.setViewportSize({ width: 1440, height: 900 });
	let releaseQuestion = () => {};
	const pendingQuestion = new Promise<void>((resolve) => {
		releaseQuestion = resolve;
	});
	const sentQuestions: string[] = [];
	await page.route("**/api", async (route) => {
		const call = route.request().postDataJSON();
		if (
			call.method === "web.clarify" &&
			call.params.question.includes("Should I hold this decision?")
		) {
			sentQuestions.push(call.params.question);
			await pendingQuestion;
		}
		return route.continue();
	});
	await citePassage();
	assert.deepEqual(sentQuestions, []);
	await page
		.getByRole("textbox", { name: "Question", exact: true })
		.fill("Should I hold this decision?");
	await page.locator('#ask input[type="file"]').setInputFiles({
		name: "chat-example.png",
		mimeType: "image/png",
		buffer: png,
	});
	await page.getByRole("button", { name: "Send question" }).click();
	await page
		.getByText("Waiting for a private reply…", { exact: true })
		.waitFor();
	await page
		.getByRole("button", { name: "Request changes", exact: true })
		.click();
	assert.equal(
		await page
			.getByRole("textbox", { name: "Question", exact: true })
			.isVisible(),
		false,
	);
	await page
		.getByRole("textbox", { name: "Requested changes", exact: true })
		.fill("Keep keyboard access.");
	await page.getByRole("button", { name: "Ask privately" }).click();
	releaseQuestion();

	await page
		.getByText("Keep the delivery decision open while we discuss the evidence.")
		.waitFor();
	assert.match(
		sentQuestions[0],
		/Passage in review \d+: Verified keyboard focus in this fixture\.[\s\S]*Question: Should I hold this decision\?/,
	);
	await page
		.locator(".reader-transcript")
		.getByRole("img", { name: "chat-example.png" })
		.waitFor();
	await page
		.getByRole("textbox", { name: "Question", exact: true })
		.fill("Should I hold this decision? Refer to the previous image.");
	await page.getByRole("button", { name: "Send question" }).click();
	await page
		.getByText("Keep the delivery decision open while we discuss the evidence.")
		.nth(1)
		.waitFor();
	await page
		.getByRole("button", { name: "Request changes", exact: true })
		.click();
	assert.equal(
		await page
			.getByRole("textbox", { name: "Requested changes", exact: true })
			.textContent(),
		"Keep keyboard access.",
	);
	assert.equal(
		await page.getByRole("textbox", { name: "Answered questions" }).isVisible(),
		false,
	);
	await page.locator("#reader-organizer > summary").click();
	await page
		.getByRole("textbox", { name: "Free-form notes", exact: true })
		.fill("Fix focus. Maybe shortcuts later.");
	await page.getByRole("button", { name: "Organize notes" }).click();
	await page.getByText("Draft updated.", { exact: false }).waitFor();
	assert.equal(
		await page
			.getByRole("textbox", { name: "Requested changes", exact: true })
			.textContent(),
		"Keep keyboard access.\nFix focus.",
	);
	await page
		.getByText("Answered questions and future work", { exact: true })
		.click();
	assert.equal(
		await page
			.getByRole("textbox", { name: "Optional future work", exact: true })
			.textContent(),
		"Consider shortcuts.",
	);
	const unchanged = call("objective.get", objective) as {
		inbox: { ref: string; status: string }[];
		followUp: unknown;
		gate: { open: boolean };
	};
	assert.equal(
		unchanged.inbox.find((item) => item.ref === decision.ref)?.status,
		"pending",
	);
	assert.equal(unchanged.followUp, null);
	assert.equal(unchanged.gate.open, false);

	await page
		.getByRole("textbox", { name: "Answered questions", exact: true })
		.fill("Private question already answered.");
	await page
		.getByRole("textbox", { name: "Requested changes", exact: true })
		.fill("Private change draft.");
	await page.locator('#feedback-files input[type="file"]').setInputFiles({
		name: "private-feedback.png",
		mimeType: "image/png",
		buffer: png,
	});
	await page.getByRole("button", { name: "Save draft" }).click();
	await page.getByText("Draft saved.").waitFor();
	await page.reload();
	await page
		.getByRole("heading", { name: "Request changes", exact: true })
		.waitFor();
	const saved = call("feedback.get", {
		...objective,
		result: first.number,
	}) as {
		changes: string;
		files: { id: string; name: string }[];
	};
	assert.equal(
		saved.changes,
		`Private change draft.[attachment:${saved.files[0].id}]`,
	);
	await page.getByRole("img", { name: "private-feedback.png" }).waitFor();
	assert.equal(
		readFileSync(
			core.attachments.file(core.attachments.get(saved.files[0].id)),
		).toString("base64"),
		png.toString("base64"),
	);
	await page
		.getByRole("textbox", { name: "Requested changes", exact: true })
		.fill("Correct the private focus issue.");
	await page
		.getByText("Answered questions and future work", { exact: true })
		.click();
	await page
		.getByRole("textbox", { name: "Optional future work", exact: true })
		.fill("Private suggestion for a mobile audit.");
	await page.locator('#feedback-files input[type="file"]').setInputFiles({
		name: "private-feedback.png",
		mimeType: "image/png",
		buffer: png,
	});
	if (evidence)
		await page.screenshot({ path: join(evidence, "reader-feedback.png") });
	await page.locator(".reader-more > summary").click();
	const [download] = await Promise.all([
		page.waitForEvent("download"),
		page.getByRole("link", { name: "Download HTML" }).click(),
	]);
	const downloaded = readFileSync(await download.path(), "utf8");
	assert.match(downloaded, /Review the design components/);
	assert.doesNotMatch(
		downloaded,
		/private (focus|suggestion|question)|private-feedback\.png/i,
	);
	assert.ok(!downloaded.includes(png.toString("base64")));
	// Drop the first response after the server saves the answer.
	const inbox = await browser.newPage();
	await inbox.goto(new URL("#inbox", address).href);
	await inbox.getByRole("button", { name: "Choose an option" }).click();
	await inbox.getByRole("combobox", { name: "Answer" }).click();
	await inbox.getByRole("option", { name: "A", exact: true }).click();
	let attempts = 0;
	await inbox.route("**/api", async (route) => {
		if (
			route.request().postDataJSON().method === "inbox.resolve" &&
			++attempts === 1
		) {
			const saved = await route.fetch();
			assert.equal(saved.status(), 200);
			return route.abort("connectionreset");
		}
		return route.continue();
	});
	await inbox.getByRole("button", { name: "Resolve decision" }).click();
	await inbox
		.getByText("No decisions are blocking work.")
		.or(inbox.getByRole("alert"))
		.waitFor();
	assert.equal(
		await inbox.getByRole("dialog").isVisible(),
		false,
		(await inbox.locator("#formError").textContent()) ?? "",
	);
	assert.equal(attempts, 2);
	await inbox.close();
	await page.getByRole("button", { name: "Submit feedback" }).click();
	await page.getByText("Feedback submitted.", { exact: true }).waitFor();
	assert.equal(
		await page.getByRole("button", { name: "Submit feedback" }).isDisabled(),
		true,
	);
	const requested = call("objective.get", objective) as {
		followUp: { review: number; text: string; dispatch: string };
	};
	assert.deepEqual(
		{
			review: requested.followUp.review,
			text: requested.followUp.text,
			dispatch: requested.followUp.dispatch,
		},
		{
			review: first.number,
			text: "Correct the private focus issue.",
			dispatch: "sent",
		},
	);
	call("objective.plan", {
		...objective,
		playbook: "bug-fix",
		followUpOf: first.number,
		steps: [{ id: "fix", title: "Correct focus" }],
	});
	call("step.start", { ...objective, step: "fix" });
	call("step.done", {
		...objective,
		step: "fix",
		evidence: "Checked focus in fixture.",
	});
	const next = call("objective.finish", {
		...objective,
		body: "Corrected focus",
		html,
		deliverables: ["artifact"],
	}) as { number: number };
	await page.reload();
	await page
		.getByRole("link", { name: `Read response in review ${next.number}` })
		.click();
	await page
		.getByRole("link", { name: `review ${first.number}`, exact: true })
		.waitFor();
	const local = { id: "reader-no-session" };
	call("objective.add", {
		...local,
		intent: "Review without an owner session",
	});
	call("objective.start", local);
	const localReview = call("objective.finish", {
		...local,
		body: "Local report",
		html,
		deliverables: ["artifact"],
	}) as { number: number };
	await page.setViewportSize({ width: 390, height: 820 });
	await page.goto(
		new URL(
			`read?objective=${local.id}&number=${localReview.number}#conversation`,
			address,
		).href,
	);
	await page
		.getByRole("heading", { name: "Private conversation", exact: true })
		.waitFor();
	assert.ok(
		await page.getByRole("button", { name: "Send question" }).isDisabled(),
	);
	await page.getByRole("button", { name: "Close panel" }).click();
	await citePassage();
	const menu = await page.getByLabel("More review actions").boundingBox();
	const location = await page
		.getByRole("combobox", { name: "Review version" })
		.boundingBox();
	assert.ok(menu && location);
	assert.ok(
		Math.abs(menu.y - location.y) < 6,
		"More stays in the top row on mobile",
	);
	await page
		.getByRole("textbox", { name: "Question", exact: true })
		.fill("Add a keyboard example.");
	await page
		.getByRole("button", { name: "Add to change draft", exact: true })
		.click();
	const changes = page.getByRole("textbox", {
		name: "Requested changes",
		exact: true,
	});
	assert.match(
		(await changes.textContent()) ?? "",
		/Verified keyboard focus[\s\S]*Add a keyboard example/,
	);
	const unsaved = call("feedback.get", {
		...local,
		result: localReview.number,
	}) as { changes?: string };
	assert.ok(!unsaved.changes);
	await page.getByRole("button", { name: "Save draft" }).click();
	await page.getByText("Draft saved.", { exact: true }).waitFor();
	const savedNote = call("feedback.get", {
		...local,
		result: localReview.number,
	}) as { changes: string; submitted: boolean };
	assert.match(
		savedNote.changes,
		/Verified keyboard focus[\s\S]*Add a keyboard example/,
	);
	assert.ok(!savedNote.submitted);
	if (evidence)
		await page.screenshot({
			path: join(evidence, "reader-mobile-draft.png"),
			animations: "disabled",
		});
	await page.getByRole("button", { name: "Ask privately" }).click();
	await page
		.getByRole("button", { name: /Report passage.*Verified keyboard focus/ })
		.click();
	assert.equal(await page.locator("#reader-panel").isVisible(), false);
	await artifact.locator("[data-quoted]").waitFor();

	await page.getByRole("button", { name: "Ask privately" }).click();
	await page
		.getByRole("button", { name: "Remove passage", exact: true })
		.click();
	await artifact.locator("[data-quoted]").waitFor({ state: "detached" });
	await page.keyboard.press("Escape");

	await page.getByRole("button", { name: "Mark as done", exact: true }).click();
	const dialog = page.getByRole("dialog");
	await dialog
		.getByText(`Accept review ${localReview.number}`, { exact: false })
		.waitFor();
	await page.keyboard.press("Escape");
	assert.equal(await dialog.isVisible(), false);
	assert.equal(
		(call("objective.get", local) as { status: string }).status,
		"ready",
	);
	await page.getByRole("button", { name: "Mark as done", exact: true }).click();
	await dialog
		.getByRole("button", { name: "Mark as done", exact: true })
		.click();
	await page
		.getByText(`Review ${localReview.number} accepted.`, { exact: true })
		.waitFor();
	assert.equal(
		(call("objective.get", local) as { status: string }).status,
		"done",
	);
	const markdown = { id: "markdown-reader" };
	call("objective.add", { ...markdown, intent: "Review plain text" });
	call("objective.start", markdown);
	const textReview = call("objective.finish", {
		...markdown,
		body: "## Plain Markdown report",
		deliverables: ["report"],
	}) as { number: number };
	await page.goto(
		new URL(
			`read?objective=${markdown.id}&number=${textReview.number}`,
			address,
		).href,
	);
	await page.getByRole("heading", { name: "Plain Markdown report" }).waitFor();
	assert.equal(await page.locator("#artifact").count(), 0);
	assert.deepEqual(errors, []);
	console.log(
		"Verified the reader layout, quote sharing, no-owner draft, private replies, exact acceptance confirmation, linked reviews and private-free downloads.",
	);
} finally {
	await browser.close();
	server.stop(true);
	core.close();
	rmSync(temp, { force: true, recursive: true });
}
