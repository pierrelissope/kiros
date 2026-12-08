import { esc } from "./ui.js";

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
				rules.privateGuidance.length
					? `<ul class="private-practices">${rules.privateGuidance.map((rule) => `<li>${esc(rule)}</li>`).join("")}</ul>`
					: "<p>No private practices adopted yet.</p>"
			}
		</section>`;
	}
	return `<section class="project-rules" aria-labelledby="project-rules-heading">
		<h2 id="project-rules-heading">Project rules</h2>${content}
	</section>${privatePractices}`;
}

export async function projectRulesAction(
	action,
	path,
	{ api, form, rules, isCurrent },
) {
	if (action === "project-instructions") {
		if (!rules || rules.error) return;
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
