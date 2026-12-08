import { inboxAction, inboxView } from "./inbox.js";
import { downloadPatch, objectiveView } from "./objective.js";
import { esc, icon } from "./ui.js";

const $ = (selector) => document.querySelector(selector);
const groups = {
	decision: ["Needs you", "circle-half"],
	running: ["In progress", "circle-notch"],
	review: ["In review", "file-text"],
	waiting: ["Waiting", "clock-counter-clockwise"],
	queued: ["Queued", "circle-dashed"],
	done: ["Done", "check-circle"],
};
const names = { codex: "Codex", claude: "Claude" };
let overview = { project: "", objectives: [], items: [] };
let objective = null;
let review = null;
let reviewNumber = null;
let reviewReadAt = 0;
let selectedStep = "";
let stepFilter = "";
let query = "";
let agent = "";
let recent = [];
let lastContent = "";
let lastRows = "";
let lastNav = "";
let requestVersion = 0;
let reading = false;
let submitForm;
let busy = false;
let toastTimer;
const modal = $("dialog");

async function api(method, params = {}) {
	const response = await fetch("/api", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ method, params }),
	});
	const instance = response.headers.get("X-Kiros-Web-Instance");
	if (
		instance &&
		instance !== document.documentElement.dataset.instance &&
		!modal.open &&
		!busy &&
		document.activeElement?.id !== "query"
	) {
		location.reload();
	}
	const result = await response.json();
	if (!response.ok) throw Error(result.error || "The factory is unavailable.");
	return result;
}
function route() {
	const hash = location.hash.slice(1);
	if (hash.startsWith("objective/"))
		return { screen: "objective", id: hash.slice(10) };
	return {
		screen: Object.hasOwn(groups, hash) || hash === "inbox" ? hash : "all",
	};
}
function href(id) {
	return `#objective/${encodeURIComponent(id)}`;
}
function question(job) {
	return overview.items.find(
		(entry) => entry.objective === job.id && entry.kind === "decision",
	);
}
function group(job) {
	if (job.status === "done") return "done";
	if (question(job)) return "decision";
	if (job.phase === "waiting") return "waiting";
	if (job.phase === "queued") return "queued";
	if (job.phase === "ready" || job.phase === "needs_attention") return "review";
	return "running";
}
function signal(job) {
	if (job.status === "done") return "Review accepted";
	const decision = question(job);
	if (decision) return decision.text;
	if (job.phase === "waiting")
		return job.blockedBy.join(" · ") || "Waiting for prerequisites";
	if (job.phase === "ready") return "Review available";
	if (job.phase === "needs_attention") return "Verification failed";
	if (job.phase === "routing") return "Selecting a playbook";
	const running = job.steps.filter((s) => s.state === "running");
	if (running.length) return running.map((s) => s.title).join(" · ");
	if (job.phase === "framing") return "Framing the objective";
	if (job.phase === "queued") return "Waiting to start";
	if (job.progress?.total && job.progress.done === job.progress.total)
		return "All steps complete";
	return job.steps.find((s) => s.state === "ready")?.title || "Planning";
}
function navLink(key, label, symbol, count) {
	const active = route().screen === key;
	return `<a class="nav ${active ? "active" : ""}" ${active ? 'aria-current="page"' : ""} href="#${key}">
   ${icon(symbol)}<span>${label}</span><small>${count}</small></a>`;
}
function updateNav() {
	const counts = Object.fromEntries(Object.keys(groups).map((key) => [key, 0]));
	for (const job of overview.objectives) counts[group(job)]++;
	const sections = Object.entries(groups).filter(
		([key]) =>
			key !== "waiting" || counts.waiting || route().screen === "waiting",
	);
	const recentJobs = recent
		.map((id) => overview.objectives.find((j) => j.id === id))
		.filter(Boolean);
	const recentLinks = recentJobs.map(
		(j) => `<a class="nav" href="${href(j.id)}" title="${esc(j.title)}">
   ${icon("clock-counter-clockwise")}<span>${esc(j.title)}</span></a>`,
	);
	const html = `<div class="label">Workspace</div>
   ${navLink("all", "All objectives", "stack", overview.objectives.length)}
   ${navLink("inbox", "Inbox", "tray", overview.items.length)}
   <div class="label">Work queue</div>
   ${sections.map(([key, [label, symbol]]) => navLink(key, label, symbol, counts[key])).join("")}
   ${recentLinks.length ? '<div class="label">Recently opened</div>' : ""}${recentLinks.join("")}`;
	if (lastNav !== html) {
		$("#nav").innerHTML = html;
		lastNav = html;
	}
	$("#projectName").textContent = overview.project || "Local factory";
}
function miniProgress(job) {
	if (!job.steps.length)
		return '<span class="noData" aria-label="No plan yet">—</span>';
	const bars = job.steps.map((s) => `<i class="${esc(s.state)}"></i>`).join("");
	return `<span class="bars" aria-hidden="true">${bars}</span><span>${job.progress.done}/${job.progress.total}</span>`;
}
function toolbar(screen) {
	const runtimes = [
		...new Set(overview.objectives.map((j) => j.ownerRuntime).filter(Boolean)),
	].sort();
	if (agent && !runtimes.includes(agent)) runtimes.push(agent);
	const options = runtimes.map(
		(r) =>
			`<option value="${esc(r)}" ${agent === r ? "selected" : ""}>${esc(names[r] || r)}</option>`,
	);
	return `<div class="head"><h1>${groups[screen]?.[0] || "All objectives"}</h1><span class="total" id="count"></span>
 <button class="btn primary" data-action="new">${icon("plus")}New objective</button></div>
 <div class="toolbar"><label class="lookup">${icon("magnifying-glass")}
 <input type="search" id="query" aria-label="Filter objectives" placeholder="Filter by title or ID" value="${esc(query)}"></label>
 <select aria-label="Filter by agent" id="owner"><option value="">All agents</option>${options.join("")}</select></div>
 <div class="columns"><span>Objective</span><span>Current activity</span><span>Agent</span><span>Steps</span></div><div id="rows"></div>`;
}
function queueRow(job) {
	const text = esc(signal(job));
	const runtime = job.ownerRuntime
		? icon("terminal") + esc(names[job.ownerRuntime] || job.ownerRuntime)
		: "—";
	return `<a class="queueRow" href="${href(job.id)}"><span class="queueTitle"><span class="id">${esc(job.id)}</span>
 <b>${esc(job.title)}</b></span><span class="signal" title="${text}">${text}</span>
 <span class="agent">${runtime}</span><span class="mini">${miniProgress(job)}</span></a>`;
}
function updateRows() {
	const { screen } = route();
	const needle = query.trim().toLocaleLowerCase();
	const visible = overview.objectives.filter(
		(j) =>
			(screen === "all" || group(j) === screen) &&
			(!agent || j.ownerRuntime === agent) &&
			`${j.id} ${j.title} ${signal(j)}`.toLocaleLowerCase().includes(needle),
	);
	$("#count").textContent = visible.length;
	const sections = Object.entries(groups).map(([key, [label, symbol]]) => {
		const jobs = visible.filter((j) => group(j) === key);
		if (!jobs.length) return "";
		return `<div class="group ${key}">${icon(symbol, `tone-${key}`)}${label}<small>${jobs.length}</small></div>${jobs.map(queueRow).join("")}`;
	});
	const html =
		sections.join("") ||
		`<p class="empty">${overview.objectives.length ? "No objectives match this view." : "The queue is empty. Create an objective to get started."}</p>`;
	if (html !== lastRows || !$("#rows").childElementCount) {
		$("#rows").innerHTML = html;
		lastRows = html;
	}
}
function render() {
	const { screen, id } = route();
	updateNav();
	$("#path").textContent =
		(overview.project || "Factory") +
		" / " +
		(screen === "objective" ? id : screen === "inbox" ? "Inbox" : "Work queue");
	document.title = `${
		screen === "objective"
			? objective?.title || id
			: screen === "inbox"
				? "Inbox"
				: groups[screen]?.[0] || "Factory"
	} · Kiros`;
	let html;
	if (screen === "objective") {
		html =
			objective?.id === id
				? objectiveView(objective, {
						filter: stepFilter,
						step: selectedStep,
						review,
					})
				: '<p class="empty">Loading objective…</p>';
	} else if (screen === "inbox") {
		html = inboxView(overview.items, overview.objectives);
	} else {
		html = toolbar(screen);
	}
	if (html !== lastContent) {
		// Keep an active queue filter editable when only the data changes.
		if (
			screen === "objective" ||
			screen === "inbox" ||
			!$("#query") ||
			document.activeElement !== $("#query")
		) {
			const expanded = new Set(
				Array.from(
					document.querySelectorAll("main details[open]"),
					(el) => el.querySelector("summary")?.textContent,
				),
			);
			$("#view").innerHTML = html;
			for (const details of document.querySelectorAll("main details")) {
				if (expanded.has(details.querySelector("summary")?.textContent))
					details.open = true;
			}
			lastContent = html;
		}
	}
	if ($("#rows")) updateRows();
}
// A navigation or a more recent read supersedes every older response.
async function refresh() {
	const version = ++requestVersion;
	const { screen, id } = route();
	reading = true;
	try {
		const [factory, detail] = await Promise.all([
			api("web.overview"),
			screen === "objective" ? api("objective.get", { id }) : null,
		]);
		if (version !== requestVersion) return;
		const latest = detail?.results?.at(-1)?.number;
		const number = reviewNumber ?? latest;
		let saved =
			number === review?.number && id === objective?.id ? review : null;
		if (
			number &&
			(!saved ||
				saved.url !==
					(detail.results.find((r) => r.number === number)?.url ?? undefined) ||
				Date.now() - reviewReadAt > 60000)
		) {
			// A review can become stale, or gain a PR URL, while its number stays the same.
			saved = await api("result.get", { id, number });
			if (version === requestVersion) reviewReadAt = Date.now();
		}
		if (version !== requestVersion) return;
		overview = factory;
		objective = detail;
		review = saved;
		if (detail)
			recent = [id, ...recent.filter((old) => old !== id)].slice(0, 4);
		$("#network").hidden = true;
		render();
	} catch (error) {
		if (version !== requestVersion) return;
		$("#network").textContent = `Couldn’t refresh · ${error.message}`;
		$("#network").hidden = false;
		if (screen === "objective" && !objective)
			$("#view").innerHTML =
				'<p class="empty">This objective is unavailable. <a href="#all">Back to queue</a></p>';
	} finally {
		if (version === requestVersion) reading = false;
	}
}
function tell(text) {
	clearTimeout(toastTimer);
	$("#message").textContent = text;
	toastTimer = setTimeout(() => ($("#message").textContent = ""), 7500);
}
function openDialog(title) {
	$("#modalTitle").textContent = title;
	$("#formError").hidden = true;
	$("#ok").hidden = false;
	if (!modal.open) modal.showModal();
}
function fieldControl(field) {
	const name = esc(field.name);
	const attrs = `name="${name}" ${field.required ? "required" : ""}`;
	if (field.type === "checkboxes") {
		return `<fieldset class="choices"><legend>${esc(field.label)}</legend>${field.options.map((o) => `<label><input type="checkbox" name="${name}" value="${esc(o.value)}"> ${esc(o.label)}</label>`).join("")}</fieldset>`;
	}
	let control;
	if (field.type === "select") {
		const options = field.options
			.map(
				(o) =>
					`<option value="${esc(o.value)}" ${o.value === field.value ? "selected" : ""}>${esc(o.label)}</option>`,
			)
			.join("");
		control = `<select ${attrs}>${options}</select>`;
	} else if (field.type === "textarea") {
		control = `<textarea ${attrs}>${esc(field.value)}</textarea>`;
	} else {
		control = `<input type="text" ${attrs} value="${esc(field.value)}">`;
	}
	return `<label class="field">${esc(field.label)}${control}</label>`;
}
function form(config, callback) {
	submitForm = callback;
	openDialog(config.title);
	$("#ok").textContent = config.submit || "Save";
	const description = config.description
		? `<p class="description">${esc(config.description)}</p>`
		: "";
	$("#fields").innerHTML =
		description + config.fields.map(fieldControl).join("");
	(modal.querySelector("textarea,select,input") || $("#ok")).focus();
}
function newObjective() {
	const id = crypto.randomUUID();
	form(
		{
			title: "New objective",
			fields: [
				{
					name: "intent",
					label: "Desired outcome",
					type: "textarea",
					required: true,
				},
				{
					name: "deliverables",
					label: "Requested deliverables (optional)",
					type: "checkboxes",
					options: [
						{ value: "patch", label: "Patch" },
						{ value: "pr", label: "Pull request" },
						{ value: "report", label: "Report" },
						{ value: "artifact", label: "Artifact" },
					],
				},
			],
			submit: "Add to queue",
		},
		async ({ intent }, data) => {
			const row = await api("objective.add", {
				id,
				intent,
				deliverables: data.getAll("deliverables"),
			});
			location.hash = href(row.id);
			return "Objective queued.";
		},
	);
}
function objectiveAction(action, retry) {
	const id = objective.id,
		number = review?.number;
	if (action === "complete") {
		form(
			{
				title: "Mark objective as done?",
				description: `Accept review ${number} and move this objective to Done. Its review and deliverables will stay available.`,
				fields: [],
				submit: "Mark as done",
			},
			async () => {
				await api("objective.complete", { id, review: number });
				return "Objective marked as done.";
			},
		);
	} else if (action === "context") {
		form(
			{
				title: "Add context",
				fields: [
					{
						name: "text",
						label: "Context for the agents",
						type: "textarea",
						required: true,
					},
				],
				submit: "Add",
			},
			async ({ text }) => {
				await api("objective.context", { id, text });
				return "Context saved.";
			},
		);
	} else if (action === "follow") {
		const pending = objective.followUp;
		if (retry && pending?.dispatch === "pending") {
			form(
				{
					title: "Retry follow-up",
					description: pending.text,
					fields: [],
					submit: "Retry",
				},
				async () => {
					const result = await api("objective.followUp", {
						id,
						review: pending.review,
						text: pending.text,
					});
					return result.dispatch === "sent"
						? "Follow-up sent to the agent."
						: result.reason || "Check delivery in the objective.";
				},
			);
			return;
		}
		form(
			{
				title: "Request follow-up",
				description: `This request will be linked to review ${number}.`,
				fields: [
					{
						name: "text",
						label: "Requested changes",
						type: "textarea",
						required: true,
						value: pending?.review === number ? pending.text : "",
					},
				],
				submit: "Send",
			},
			async ({ text }) => {
				const result = await api("objective.followUp", {
					id,
					review: number,
					text,
				});
				if (result.dispatch === "sent") return "Follow-up sent to the agent.";
				return (
					result.reason ||
					(result.dispatch === "unconfirmed"
						? "Delivery is unconfirmed. Check the agent’s terminal."
						: "Follow-up saved. Delivery is pending.")
				);
			},
		);
	} else if (action === "run") {
		const runtimes = objective.owner
			? [objective.owner.runtime]
			: ["codex", "claude"];
		form(
			{
				title: "Launch agent",
				description:
					"Kiros prepares the objective checkout and opens or reconnects its Herdr session.",
				fields: [
					{
						name: "runtime",
						label: "Agent",
						type: "select",
						options: runtimes.map((r) => ({ value: r, label: names[r] })),
					},
				],
				submit: "Launch",
			},
			async ({ runtime }) => {
				const result = await api("objective.run", { id, runtime });
				return `Session open · ${result.address || runtime}`;
			},
		);
	}
}
function search() {
	submitForm = null;
	openDialog("Search objectives");
	$("#ok").hidden = true;
	$("#fields").innerHTML =
		'<input aria-label="Title or ID" id="lookup" type="search" placeholder="Title or ID"><div class="searchHits"></div>';
	function hits() {
		const q = $("#lookup").value.toLocaleLowerCase();
		$(".searchHits").innerHTML =
			overview.objectives
				.filter((j) => `${j.id} ${j.title}`.toLocaleLowerCase().includes(q))
				.map(
					(j) =>
						'<a class="hit" href="' +
						href(j.id) +
						'">' +
						esc(j.title) +
						"<small>" +
						esc(j.id) +
						"</small></a>",
				)
				.join("") || '<p class="empty">No matching objectives.</p>';
	}
	$("#lookup").oninput = hits;
	hits();
	$("#lookup").focus();
}
$("#form").onsubmit = async (event) => {
	event.preventDefault();
	if (busy) return;
	if (!submitForm) {
		modal.querySelector(".hit")?.click();
		return;
	}
	const values = Object.fromEntries(
		Array.from(new FormData($("#form")), ([k, v]) => [k, String(v).trim()]),
	);
	busy = true;
	$("#ok").disabled = true;
	$("#cancel").disabled = true;
	$("#formError").hidden = true;
	try {
		const receipt = await submitForm(values, new FormData($("#form")));
		modal.close();
		tell(receipt || "Saved.");
		await refresh();
	} catch (error) {
		$("#formError").textContent = error.message;
		$("#formError").hidden = false;
	} finally {
		busy = false;
		$("#ok").disabled = false;
		$("#cancel").disabled = false;
	}
};
modal.addEventListener("cancel", (e) => {
	if (busy) e.preventDefault();
});
$("#cancel").onclick = () => modal.close();
$("#menu").innerHTML = icon("sidebar-simple");
function toggleMenu(show) {
	document.body.classList.toggle("menu", show);
	$("#menu").setAttribute("aria-expanded", String(show));
}
$("#menu").onclick = () =>
	toggleMenu(!document.body.classList.contains("menu"));
$("#search").innerHTML =
	`${icon("magnifying-glass")}<span>Search</span><kbd>⌘ K</kbd>`;
$("#search").onclick = search;
document.addEventListener("keydown", (e) => {
	if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
		e.preventDefault();
		if (!modal.open) search();
	}
	if (e.key === "Escape") toggleMenu(false);
});
document.addEventListener("input", (e) => {
	if (e.target.id === "query") {
		query = e.target.value;
		updateRows();
	}
});
document.addEventListener("change", (e) => {
	if (e.target.id === "owner") {
		agent = e.target.value;
		updateRows();
	}
});
document.addEventListener("click", (event) => {
	if (event.target.closest(".skip")) {
		event.preventDefault();
		$("#view").focus();
		return;
	}
	if (event.target.closest(".hit")) modal.close();
	if (event.target.closest("#rail a")) toggleMenu(false);
	const button = event.target.closest("[data-action]");
	if (!button) return;
	const { action, id } = button.dataset;
	if (action === "new") newObjective();
	else if (action === "queue") location.hash = "#all";
	else if (action.startsWith("inbox-")) {
		const entry =
			overview.items.find((i) => i.ref === id) ||
			objective?.inbox.find((i) => i.ref === id);
		if (entry) inboxAction(action, entry, { api, form });
	} else if (objective) {
		if (action === "filter") {
			stepFilter = stepFilter === id ? "" : id;
			render();
			Array.from(document.querySelectorAll('[data-action="filter"]'))
				.find((el) => el.dataset.id === id)
				?.focus();
		} else if (action === "step") {
			selectedStep = id;
			stepFilter = "";
			render();
			document
				.getElementById(`step-${id}`)
				?.scrollIntoView({ block: "nearest" });
		} else if (action === "review") {
			reviewNumber = Number(id);
			refresh();
		} else if (action === "patch" && review) downloadPatch(objective, review);
		else objectiveAction(action, button.dataset.retry === "true");
	}
});
window.addEventListener("hashchange", () => {
	stepFilter = "";
	selectedStep = "";
	reviewNumber = null;
	objective = null;
	review = null;
	lastContent = "";
	query = "";
	agent = "";
	toggleMenu(false);
	render();
	window.scrollTo(0, 0);
	refresh();
});
document.addEventListener("visibilitychange", () => {
	if (!document.hidden && !busy && !modal.open) refresh();
});
setInterval(() => {
	if (!document.hidden && !busy && !reading && !modal.open) refresh();
}, 6000);
refresh();
