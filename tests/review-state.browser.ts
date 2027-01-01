import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { withCompiledWeb } from "./fixtures/compiled-web";
import { isolateBrowserTest } from "./fixtures/isolated-path";

isolateBrowserTest(import.meta.path);
const evidence = process.argv[2];
if (evidence) mkdirSync(evidence, { recursive: true });

const merged = {
	number: 128,
	head: "5f338fd78",
	url: "https://example.org/release/pull/42",
	pullRequest: { state: "merged", review: 128 },
};
const update = { number: 129, head: "f6622c2d1", pullRequest: null };

await withCompiledWeb(
	async (browser, address) => {
		const page = await browser.newPage({
			viewport: { width: 1280, height: 800 },
		});
		page.setDefaultTimeout(5000);
		const errors: string[] = [];
		page.on("pageerror", (error) => errors.push(error.message));
		const completions: number[] = [];
		let latest = 129;
		let review = "running";
		let delay: Promise<void> | undefined;

		await page.route("**/api", async (route) => {
			const { method, params } = route.request().postDataJSON();
			if (method === "objective.complete") {
				completions.push(params.review);
				return route.fulfill({ json: {} });
			}
			if (method === "result.get") {
				return route.fulfill({
					json: {
						...(params.number === 128 ? merged : update),
						review:
							params.number === 128
								? "Published the release notes."
								: "Added installation instructions.",
						stale: false,
						checks: [{ command: "bun test", passed: true }],
						deliverables: [{ kind: params.number === 128 ? "pr" : "report" }],
					},
				});
			}
			const accepted = completions.includes(latest);
			const eligible = !accepted && review === "passed";
			if (method === "review.status")
				return route.fulfill({
					json: {
						latest: params.result === latest,
						required: !eligible,
						session: null,
					},
				});
			if (method !== "objective.get" && method !== "web.overview")
				return route.continue();
			const status = accepted
				? "done"
				: review === "correcting"
					? "active"
					: "ready";
			const snapshot = {
				status,
				phase: status === "active" ? "executing" : status,
				pullRequest: merged.pullRequest,
				acceptance: {
					number: latest,
					review,
					eligible,
					reason: eligible
						? null
						: "The latest result requires a passing independent review.",
					findings: ["changes_requested", "correcting"].includes(review)
						? ["Add the upgrade command."]
						: [],
					required: true,
					managed: true,
					reviewObjective: "release-review",
					reviewer: "treviewer",
					checks: "passed",
					integrated: null,
				},
			};
			const results = latest === 128 ? [merged] : [merged, update];
			const held = method === "objective.get" ? delay : undefined;
			if (held) delay = undefined;
			const response = await route.fetch();
			const json = await response.json();
			if (method === "web.overview") {
				Object.assign(json.objectives[0], {
					status,
					phase: snapshot.phase,
					pullRequest: merged.pullRequest,
					reviewOrder: latest,
				});
			} else {
				Object.assign(json, snapshot, { results });
				await held;
			}
			await route.fulfill({ response, json });
		});

		const capture = async (name: string) => {
			if (!evidence) return;
			await page.evaluate(async () => {
				await document.fonts.ready;
			});
			await page.screenshot({
				path: join(evidence, `${name}.png`),
				animations: "disabled",
			});
		};
		const refresh = () =>
			page.evaluate(() =>
				document.dispatchEvent(new Event("visibilitychange")),
			);
		const header = page.locator(".detailHead");
		const done = header.getByRole("button", { name: "Mark as done" });
		const detail = new URL("react#objective/release", address);
		await page.goto(detail.href);
		await page.getByText("Added installation instructions.").waitFor();
		await capture("running");
		assert.doesNotMatch(
			(await page.locator("#rows").textContent()) ?? "",
			/PR merged/i,
		);
		assert.doesNotMatch((await header.textContent()) ?? "", /PR merged/i);
		assert.equal(await done.count(), 0);
		await header.getByText("Independent review running").waitFor();
		await page.setViewportSize({ width: 390, height: 844 });
		await capture("mobile");
		assert(await header.evaluate((el) => el.scrollWidth <= el.clientWidth));
		await page.setViewportSize({ width: 1280, height: 800 });
		for (const [state, label] of [
			["failed", /Independent review failed/i],
			["queued", /Independent review queued/i],
			["running", /Independent review running/i],
			["changes_requested", /changes requested/i],
			["correcting", /correcting/i],
		] as const) {
			review = state;
			await refresh();
			await header.getByText(label).first().waitFor();
			assert.equal(await done.count(), 0);
			if (state === "changes_requested") await capture("changes");
		}

		latest = 128;
		review = "passed";
		await page.reload();
		await done.press("Enter");
		const dialog = page.getByRole("alertdialog");
		await dialog.getByText(/Accept review 128/).waitFor();
		latest = 129;
		review = "running";
		await dialog.getByRole("button", { name: "Mark as done" }).press("Enter");
		await page.getByText(/Review 129 replaced review 128/i).waitFor();
		await page.getByText("Added installation instructions.").waitFor();
		assert.equal(await done.count(), 0);
		assert.deepEqual(completions, []);
		review = "passed";
		await refresh();
		await done.waitFor();
		await page.getByRole("button", { name: "Review 128", exact: true }).click();
		await page.getByText("Published the release notes.").waitFor();
		await page.getByText("PR merged", { exact: true }).waitFor();
		assert.equal(await done.count(), 0);
		await header.getByRole("link", { name: "Open result 129" }).click();
		await done.press("Enter");
		await dialog.getByText(/Accept review 129/).waitFor();
		await page.keyboard.press("Escape");
		assert(await done.evaluate((el) => el.matches(":focus")));

		const release = Promise.withResolvers<void>();
		delay = release.promise;
		const started = page.waitForRequest(
			(req) =>
				req.url().endsWith("/api") &&
				req.postDataJSON().method === "objective.get",
		);
		await refresh();
		const held = await started;
		review = "running";
		await refresh();
		await done.waitFor({ state: "detached" });
		const settled = page.waitForEvent("requestfinished", (req) => req === held);
		release.resolve();
		await settled;
		await page.evaluate(
			() =>
				new Promise<void>((resolve) =>
					requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
				),
		);
		assert.equal(await done.count(), 0);

		await page.goto(new URL("read?objective=release&number=129", address).href);
		const reader = page.locator("#reader-accept");
		await reader.waitFor();
		assert(await reader.isDisabled());
		review = "passed";
		await page.goto(new URL("read?objective=release&number=128", address).href);
		await reader.waitFor();
		assert(await reader.isDisabled());
		const readerDialog = page.getByRole("dialog");
		const openLatest = page.getByRole("link", { name: "Open review 129" });
		for (const change of ["submit", "refresh"]) {
			latest = 128;
			await page.reload();
			await reader.click();
			await readerDialog.getByText(/Accept review 128/).waitFor();
			latest = 129;
			if (change === "refresh") await refresh();
			else
				await readerDialog
					.getByRole("button", { name: "Mark as done" })
					.click();
			await readerDialog.waitFor({ state: "hidden" });
			assert(await openLatest.evaluate((el) => el.matches(":focus")));
			assert(await reader.isDisabled());
			assert.deepEqual(completions, []);
		}
		await refresh();
		await page.waitForLoadState("networkidle");
		assert(await openLatest.evaluate((el) => el.matches(":focus")));
		await capture("reader");
		await page.keyboard.press("Enter");
		await page.getByText("Added installation instructions.").waitFor();
		await reader.click();
		await readerDialog.getByText(/Accept review 129/).waitFor();
		await page.keyboard.press("Escape");
		assert.deepEqual(completions, []);

		await page.goto(new URL("legacy/#objective/release", address).href);
		await done.click();
		await dialog.getByRole("button", { name: "Mark as done" }).click();
		await page.getByText("Objective marked as done.").waitFor();
		await done.waitFor({ state: "detached" });
		assert.deepEqual(completions, [129]);
		assert.deepEqual(errors, []);
	},
	{ build: true },
);
