import { esc } from "./ui.js";

function riskPolicyView({
	mergeBelow,
	lowRiskPaths,
	mode,
	disabledLevels,
	humanReviewPaths,
}) {
	return `<section class="project-rules" aria-labelledby="pr-risk-policy-heading">
		<h2 id="pr-risk-policy-heading">Pull request risk policy</h2>
		<button class="btn" type="button" data-action="project-risk-policy">Edit pull request risk policy</button>
		<p>${mode === "automatic" ? "Automatic merge mode" : "Observation mode. Kiros records decisions without merging."}</p>
		<p>${mergeBelow === null ? "Automatic merge is disabled." : `Risk levels below ${esc(mergeBelow)} qualify for automatic merge, subject to GitHub checks.`}</p>
		${disabledLevels.length ? `<p>Levels always sent to review: ${esc(disabledLevels.join(", "))}.</p>` : ""}
		<p>Stored in this clone.</p>
		${
			lowRiskPaths.length
				? `<h3>Paths eligible for level 1</h3>
					<ul class="project-guides">${lowRiskPaths.map((path) => `<li><code>${esc(path)}</code></li>`).join("")}</ul>`
				: "<p>No paths are eligible for level 1.</p>"
		}
		${
			humanReviewPaths.length
				? `<h3>Project paths that require human review</h3>
			<ul class="project-guides">${humanReviewPaths.map((path) => `<li><code>${esc(path)}</code></li>`).join("")}</ul>`
				: ""
		}
	</section>`;
}

export function projectRulesView(rules) {
	let content = '<p role="status">Loading project rules…</p>';
	let privatePractices = "";
	if (rules?.error) {
		content = `<p role="alert">${esc(rules.error)}</p>`;
	} else if (rules) {
		content = `<p>${rules.storage === "local" ? "Stored in this clone" : "Stored in the repository"} · .kiros/</p>
		<button class="btn" type="button" data-action="project-instructions">Project instructions</button>
		<h3>Markdown guides</h3>
		<p>Link guides from README.md so agents can find them.</p>
		${
			rules.guides.length
				? `<ul class="project-guides">${rules.guides.map((path) => `<li><button class="btn" type="button" data-action="project-guide" data-id="${esc(path)}">${esc(path)}</button></li>`).join("")}</ul>`
				: "<p>No Markdown guides yet.</p>"
		}
		<button class="btn" type="button" data-action="project-guide-new">New guide</button>`;
		privatePractices = `<section class="project-rules" aria-labelledby="private-practices-heading">
			<h2 id="private-practices-heading">Private practices</h2>
			<p>Applies to future objectives in this clone.</p>
			${
				rules.privatePractices.length
					? `<ul class="private-practices" role="list">${rules.privatePractices
							.map(
								({
									id,
									text,
								}) => `<li><span id="private-practice-${id}">${esc(text)}</span>
									<div class="private-practice-actions">
										<button class="btn" type="button" data-action="project-private-edit" data-id="${id}" aria-describedby="private-practice-${id}">Edit</button>
										<button class="btn" type="button" data-action="project-private-delete" data-id="${id}" aria-describedby="private-practice-${id}">Delete</button>
									</div>
								</li>`,
							)
							.join("")}</ul>`
					: "<p>No private practices yet.</p>"
			}
			<button class="btn" type="button" data-action="project-private-add">Add private practice</button>
		</section>`;
	}
	return `<section class="project-rules" aria-labelledby="project-rules-heading">
		<h2 id="project-rules-heading">Project rules</h2>${content}
	</section>${rules?.riskPolicy ? riskPolicyView(rules.riskPolicy) : ""}${privatePractices}`;
}

function editRiskPolicy(previous, { api, form }) {
	const paths = (value) =>
		value
			.split("\n")
			.map((line) => line.trim())
			.filter(Boolean);
	form(
		{
			title: "Edit pull request risk policy",
			description:
				"Automatic mode allows Kiros to attempt a merge after verification. Observation mode records what Kiros would do.",
			fields: [
				{
					name: "mode",
					label: "Mode",
					type: "select",
					value: previous.mode,
					options: [
						{ value: "observe", label: "Observation" },
						{ value: "automatic", label: "Automatic merge" },
					],
				},
				{
					name: "mergeBelow",
					label: "Eligible risk levels",
					type: "select",
					value: String(previous.mergeBelow ?? "off"),
					options: [
						{ value: "off", label: "None" },
						{ value: "2", label: "Level 1 only" },
						{ value: "3", label: "Levels 1–2" },
						{ value: "4", label: "Levels 1–3" },
						{ value: "5", label: "Levels 1–4" },
					],
				},
				{
					name: "lowRiskPaths",
					label: "Level 1 paths (one .md or .txt file per line)",
					type: "textarea",
					value: previous.lowRiskPaths.join("\n"),
				},
				{
					name: "humanReviewPaths",
					label: "Human review paths (one per line, end folders with /)",
					type: "textarea",
					value: previous.humanReviewPaths.join("\n"),
				},
				{
					name: "disabledLevels",
					label: "Levels that always require review (comma-separated)",
					value: previous.disabledLevels.join(", "),
				},
			],
		},
		async ({
			mode,
			mergeBelow,
			lowRiskPaths,
			humanReviewPaths,
			disabledLevels,
		}) => {
			await api("project.setRiskPolicy", {
				previous,
				policy: {
					mode,
					mergeBelow: mergeBelow === "off" ? null : Number(mergeBelow),
					lowRiskPaths: paths(lowRiskPaths),
					humanReviewPaths: paths(humanReviewPaths),
					disabledLevels: disabledLevels.trim()
						? disabledLevels.split(",").map(Number)
						: [],
				},
			});
			return "Pull request risk policy saved.";
		},
	);
}

function privatePracticeAction(action, id, { api, form, rules }) {
	const adding = action === "project-private-add";
	const practice = rules.privatePractices.find((row) => row.id === Number(id));
	if (!adding && !practice) return;
	if (action === "project-private-delete") {
		form(
			{
				title: "Delete private practice",
				description: `Remove this practice from future objectives in this clone?\n\n${practice.text}`,
				fields: [],
				submit: "Delete",
			},
			async () => {
				await api("project.privatePractice.delete", {
					id: practice.id,
					revision: practice.revision,
				});
				return "Private practice deleted.";
			},
		);
		return;
	}

	form(
		{
			title: adding ? "Add private practice" : "Edit private practice",
			fields: [
				{
					name: "text",
					label: "Practice",
					type: "textarea",
					value: practice?.text,
					required: true,
				},
			],
		},
		async ({ text }) => {
			if (adding) await api("project.privatePractice.add", { text });
			else
				await api("project.privatePractice.update", {
					id: practice.id,
					revision: practice.revision,
					text,
				});
			return "Private practice saved.";
		},
	);
}

export async function projectRulesAction(
	action,
	path,
	{ api, form, rules, isCurrent },
) {
	if (!rules || rules.error) return;
	if (action === "project-risk-policy" && rules.riskPolicy) {
		editRiskPolicy(rules.riskPolicy, { api, form });
		return;
	}
	if (action.startsWith("project-private-")) {
		privatePracticeAction(action, path, { api, form, rules });
		return;
	}
	if (action === "project-instructions") {
		form(
			{
				title: "Project instructions",
				fields: [
					{
						name: "instructions",
						label: "Instructions",
						type: "textarea",
						value: rules.instructions,
					},
				],
			},
			async (_values, raw) => {
				await api("web.saveProjectInstructions", {
					previous: rules.instructions,
					instructions: raw.get("instructions"),
				});
				return "Project instructions saved.";
			},
		);
		return;
	}

	const creating = action === "project-guide-new";
	const guide = creating ? null : await api("web.readProjectGuide", { path });
	if (!isCurrent()) return;
	form(
		{
			title: creating ? "New Markdown guide" : path,
			description: creating
				? "Use a path relative to .kiros/, such as guides/testing.md."
				: "",
			fields: [
				...(creating
					? [{ name: "path", label: "File path", required: true }]
					: []),
				{
					name: "body",
					label: "Markdown",
					type: "textarea",
					value: guide?.body,
				},
			],
		},
		async (values, raw) => {
			await api("web.saveProjectGuide", {
				path: creating ? values.path : path,
				body: raw.get("body"),
				revision: guide?.revision ?? null,
			});
			return "Markdown guide saved.";
		},
	);
}
