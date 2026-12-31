import {
	attachedFiles,
	attachedMessage,
	attachmentPicker,
} from "./attachments.js";
import { blockingDecisions, inboxAction, inboxView } from "./inbox.js";
import { installKeyboard } from "./keyboard.js";
import { messageTitle } from "./message-editor.js";
import {
	bindObjectiveIntent,
	conditions,
	downloadPatch,
	objectiveView,
} from "./objective.js";
import { projectRulesAction, projectRulesView } from "./project-rules.js";
import { bindProposal, planView, readProposal } from "./proposal.js";
import {
	loadSoundPreference,
	observeEscalations,
	setSoundsEnabled,
	settingsView,
	soundsEnabled,
	testSound,
	unlockSound,
} from "./sounds.js";
import {
	esc,
	objectiveHref as href,
	icon,
	installDialogMenus,
	newestFirst,
	objectiveGroup,
	pullRequestLabel,
	selectControl,
	statusIcon,
} from "./ui.js";

import { openWorkerTerminal } from "./workers.js";

installDialogMenus();
const $ = (selector) => document.querySelector(selector);
const groups = {
	decision: "Needs you",
	failed: "Verification failures",
	running: "In progress",
	review: "In review",
	waiting: "Waiting",
	queued: "Queued",
	"pr-open": "Open PRs",
	"pr-attention": "PR attention",
	merged: "Merged",
	done: "Completed",
	stopped: "Stopped",
};
const pages = {
	home: "Home",
	inbox: "Inbox",
	settings: "Settings",
	requests: "Requests",
};
const names = { codex: "Codex", claude: "Claude" };
let overview = { project: "", objectives: [], items: [] };
let objective = null;
let projectRules = null;
let orchestration = null;
let review = null;
let workerList = { sessions: [], available: true };
let focusedDecision = null;
let reviewReadAt = 0;
let selectedStep = "";
let stepFilter = "";
let query = "";
let agent = "";
const collapsedGroups = new Set();
// Map insertion order keeps existing links stationary. Visit order determines eviction.
const recent = new Map();
let visit = 0;
function rememberObjective(id) {
	recent.set(id, ++visit);
	if (recent.size <= 4) return;
	const oldest = Math.min(...recent.values());
	for (const [key, seen] of recent) {
		if (seen === oldest) recent.delete(key);
	}
}
let lastContent = "";
let lastRows = "";
let lastNav = "";
let requestVersion = 0;
let reading = false;
let submitForm;
let busy = false;
let sidebarAfterSubmit = false;
let toastTimer;
const modal = $("dialog");
loadSoundPreference();

// Keep this snapshot on the current history entry only, for one reload.
let updateView = history.state?.kirosUpdate;
if (updateView) {
	history.replaceState(null, "");
	query = updateView.query;
	agent = updateView.agent;
	selectedStep = updateView.selectedStep;
	stepFilter = updateView.stepFilter;
	for (const key of updateView.collapsed) collapsedGroups.add(key);
	for (const id of updateView.recent) rememberObjective(id);
}
function reloadForUpdate() {
	const scroll = [
		"#view",
		"#rows",
		"#objective-body",
		".detailHead",
		"#nav",
	].map((selector) => [selector, $(selector)?.scrollTop]);
	history.replaceState(
		{
			kirosUpdate: {
				query,
				agent,
				selectedStep,
				stepFilter,
				collapsed: [...collapsedGroups],
				recent: [...recent.keys()],
				scroll,
				expanded: Array.from(
					document.querySelectorAll("#view details[open][id]"),
					(el) => el.id,
				),
			},
		},
		"",
	);
	location.reload();
}
function restoreUpdatedView() {
	if (!updateView) return;
	for (const id of updateView.expanded) {
		const details = document.getElementById(id);
		if (details instanceof HTMLDetailsElement) details.open = true;
	}
	for (const [selector, top] of updateView.scroll)
		if (top) $(selector)?.scrollTo(0, top);
	updateView = null;
	tell("Kiros updated.");
}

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
		reloadForUpdate();
	}
	const result = await response.json();
	if (!response.ok) throw Error(result.error || "The factory is unavailable.");
	return result;
}
function route() {
	const [hash, search] = location.hash.slice(1).split("?", 2);
	const params = new URLSearchParams(search);
	if (hash.startsWith("initiative/"))
		return { screen: "requests", planId: decodeURIComponent(hash.slice(11)) };
	if (hash.startsWith("request/"))
		return { screen: "requests", requestId: decodeURIComponent(hash.slice(8)) };
	if (hash === "requests" || hash === "initiatives")
		return {
			screen: "requests",
			pendingPlans: params.get("filter") === "plans",
		};
	if (hash.startsWith("objective/"))
		return {
			screen: "objective",
			id: hash.slice(10),
			review: Number(params.get("review")),
		};
	if (hash === "inbox")
		return { screen: "inbox", decision: params.get("decision") };
	return {
		screen:
			hash === "all" ||
			Object.hasOwn(groups, hash) ||
			Object.hasOwn(pages, hash)
				? hash
				: "home",
	};
}
function question(job) {
	return overview.items.find(
		(entry) => entry.objective === job.id && entry.kind === "decision",
	);
}
function group(job) {
	const category = objectiveGroup(job, question(job));
	if (category === "review" && job.phase === "needs_attention") return "failed";
	if (category !== "done" || !job.pullRequest) return category;
	if (job.pullRequest.stale) return "pr-attention";
	if (job.pullRequest.state === "merged") return "merged";
	return job.pullRequest.state === "open" ? "pr-open" : "pr-attention";
}
function signal(job) {
	if (job.status === "done")
		return ["Review accepted", pullRequestLabel(job.pullRequest)]
			.filter(Boolean)
			.join(" · ");
	if (job.status === "stopped") return "Objective stopped";
	const decision = question(job);
	if (decision) return decision.text;
	if (job.phase === "waiting")
		return job.blockedBy.join(" · ") || "Waiting for prerequisites";
	if (job.phase === "ready")
		return [pullRequestLabel(job.pullRequest), "Review available"]
			.filter(Boolean)
			.join(" · ");
	if (job.phase === "needs_attention") return "Verification failed";
	if (job.phase === "routing") return "Selecting a playbook";
	const running = runningActivity(job);
	if (running) return running;
	if (job.phase === "framing") return "Framing the objective";
	if (job.phase === "queued") return "Waiting to start";
	if (job.progress?.total && job.progress.done === job.progress.total)
		return "All steps complete";
	return job.steps.find((s) => s.state === "ready")?.title || "Planning";
}
function navLink(key, label, glyph, count) {
	const active = route().screen === key;
	return `<a class="nav ${active ? "active" : ""}" ${count === 0 ? 'data-empty="true"' : ""} ${active ? 'aria-current="page"' : ""} href="#${key}">
   ${glyph}<span>${label}</span>${count === undefined ? "" : `<small>${count}</small>`}</a>`;
}
function updateNav() {
	const recentJobs = [...recent.keys()]
		.reverse()
		.map((id) => overview.objectives.find((j) => j.id === id))
		.filter(Boolean);
	const recentLinks = recentJobs.map(
		(
			j,
		) => `<a class="nav${route().id === j.id ? " active" : ""}" ${route().id === j.id ? 'aria-current="page"' : ""} href="${href(j.id)}" title="${esc(j.title)}">
   ${icon("clock-counter-clockwise")}<span>${esc(j.title)}</span></a>`,
	);
	const html = `
   ${navLink("home", pages.home, icon("stack"))}
   ${navLink("all", "All objectives", icon("stack"), overview.objectives.length)}
   ${navLink("inbox", pages.inbox, icon("tray"), blockingDecisions(overview.items).length)}
   ${navLink("requests", pages.requests, icon("file-text"))}
   ${recentLinks.length ? '<div class="label">Recently opened</div>' : ""}${recentLinks.join("")}
   <details id="workspace-tools" class="nav-tools"><summary>Workspace tools</summary>
    ${navLink("settings", pages.settings, icon("sliders"))}
   </details>`;
	if (lastNav !== html) {
		const focusHref =
			$("#nav").contains(document.activeElement) &&
			document.activeElement.getAttribute("href");
		const toolsOpen = $("#workspace-tools")?.open;
		const toolsFocused =
			document.activeElement === $("#workspace-tools summary");
		$("#nav").innerHTML = html;
		$("#workspace-tools").open = toolsOpen || route().screen === "settings";
		if (toolsFocused)
			$("#workspace-tools summary").focus({ preventScroll: true });
		if (focusHref)
			[...$("#nav").querySelectorAll("a")]
				.find((link) => link.getAttribute("href") === focusHref)
				?.focus({ preventScroll: true });
		lastNav = html;
	}
	$("#projectName").textContent = overview.project || "Local factory";
}
function homeSection(key, title, items, empty, links) {
	return `<section class="home-section home-${key}" aria-labelledby="home-${key}">
		<header>${statusIcon(key)}<h2 id="home-${key}">${title}</h2><span>${items.length}</span></header>
		${
			items.length
				? `<ul class="home-items">${items
						.slice(0, 3)
						.map(
							({ path, title, subtitle }) =>
								`<li><a class="home-result" href="${esc(path)}"><span><strong>${esc(title)}</strong><small>${esc(subtitle)}</small></span>${icon("arrow-right")}</a></li>`,
						)
						.join("")}</ul>`
				: `<p>${empty}</p>`
		}
		${links.length ? `<footer>${links.map(([to, label]) => `<a class="home-more" href="#${to}">${label} ${icon("arrow-right")}</a>`).join("")}</footer>` : ""}
	</section>`;
}

function homeView() {
	const jobs = overview.objectives;
	const byId = new Map(jobs.map((job) => [job.id, job]));
	const recentJobs = (key, matches) =>
		jobs.filter(matches).sort((a, b) => newestFirst(a, b, key));
	const decisions = blockingDecisions(overview.items).map((entry) => ({
		path: `#inbox?decision=${encodeURIComponent(entry.ref)}`,
		title: entry.text,
		subtitle: byId.get(entry.objective)?.title ?? entry.objective,
	}));
	const failed = recentJobs(
		"review",
		(job) => job.phase === "needs_attention",
	).map((job) => ({
		path: href(job.id),
		title: job.title,
		subtitle: "Verification failed",
	}));
	const reviews = recentJobs("review", (job) => job.phase === "ready").map(
		(job) => ({
			path: href(job.id, job.reviewOrder),
			title: job.title,
			subtitle:
				[
					job.reviewOrder && `Review ${job.reviewOrder}`,
					pullRequestLabel(job.pullRequest),
				]
					.filter(Boolean)
					.join(" · ") || "Ready for review",
		}),
	);
	const running = recentJobs("running", isInProgress).map((job) => ({
		path: href(job.id),
		title: job.title,
		subtitle: runningActivity(job) || signal(job),
	}));
	const completed = recentJobs("done", (job) => job.status === "done").map(
		(job) => ({
			path: href(job.id, job.reviewOrder),
			title: job.title,
			subtitle: signal(job),
		}),
	);
	const count = (amount, label) =>
		`${amount} ${label}${amount === 1 ? "" : "s"}`;
	const pendingPlans = (orchestration?.plans ?? [])
		.filter(needsPlanReview)
		.map((plan) => ({
			path: planHref(plan.id),
			title: plan.revisions[0].graph.title,
			subtitle: "Plan awaiting approval",
		}));
	const attentionLinks = [];
	if (decisions.length) attentionLinks.push(["inbox", "Open inbox"]);
	if (failed.length)
		attentionLinks.push(["failed", `Verification failures (${failed.length})`]);
	if (pendingPlans.length === 1)
		attentionLinks.push([pendingPlans[0].path.slice(1), "Review plan"]);
	if (pendingPlans.length > 1)
		attentionLinks.push([
			"requests?filter=plans",
			`Plans awaiting approval (${pendingPlans.length})`,
		]);
	const newButton = `<button type="button" class="btn primary" data-action="new">${icon("plus")}New request</button>`;
	const summary = [
		count(decisions.length, "blocking decision"),
		`${count(reviews.length, "result")} awaiting review`,
	];
	if (failed.length) summary.push(count(failed.length, "verification failure"));
	if (pendingPlans.length)
		summary.push(`${count(pendingPlans.length, "plan")} awaiting approval`);
	return `<div class="home">
		${
			jobs.length || pendingPlans.length
				? `<div class="home-overview">
			<div><h1>Overview</h1><p>${summary.join(" · ")}</p></div>
			${newButton}
		</div>`
				: `<div class="home-intro">
			<h1>From objectives to verified software.</h1>
			<p>Submit work, make decisions, review results. Kiros handles the execution.</p>
			${newButton}
		</div>`
		}
		<div class="home-grid">
			${homeSection("decision", "Needs you", [...decisions, ...failed, ...pendingPlans], "No decisions or verification failures.", attentionLinks)}
			${homeSection("review", "Ready for review", reviews, "No results awaiting review.", reviews.length ? [["review", "Browse reviews"]] : [])}
			${homeSection("running", "In progress", running, "No work in progress.", running.length ? [["running", "Browse work in progress"]] : [])}
			${homeSection("done", "Completed", completed, "No accepted results yet.", completed.length ? [["done", "Browse completed objectives"]] : [])}
		</div>
		<a class="home-more" href="#all">All objectives ${icon("arrow-right")}</a>
	</div>`;
}

function runningActivity(job) {
	return job.steps
		.filter((step) => step.state === "running")
		.map((step) => step.title)
		.join(" · ");
}

function isInProgress(job) {
	const category = group(job);
	return (
		category === "running" ||
		(category === "decision" && Boolean(runningActivity(job)))
	);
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
	const ownerSelect = selectControl({
		name: "owner",
		label: "Filter by agent",
		value: agent,
		options: [
			{ value: "", label: "All agents" },
			...runtimes.map((value) => ({ value, label: names[value] || value })),
		],
	});
	return `<div class="head"><h1>${groups[screen] || "All objectives"}</h1><span class="total" id="count"></span></div>
 <div class="toolbar"><label class="lookup">${icon("magnifying-glass")}
 <input type="search" id="query" aria-label="Filter objectives" placeholder="Filter by title or ID" value="${esc(query)}"></label>
 ${ownerSelect}</div>
 <div class="columns"><span>Objective</span><span>Current activity</span><span>Agent</span><span>Steps</span></div><div id="rows"></div>`;
}

function queueSignal(job, screen) {
	if (screen === "running") return runningActivity(job) || signal(job);
	return screen === "failed" ? "Verification failed" : signal(job);
}
function queueRow(job, screen) {
	const text = esc(queueSignal(job, screen));
	const state =
		screen === "running" || screen === "failed" ? screen : group(job);
	const runtime = job.ownerRuntime
		? icon("terminal") + esc(names[job.ownerRuntime] || job.ownerRuntime)
		: "—";
	return `<a class="queueRow" href="${href(job.id)}"><span class="queueTitle"><span class="id">${esc(job.id)}</span>
 <b>${esc(job.title)}</b></span><span class="signal tone-${state}" title="${text}">${statusIcon(state, "activity-icon")}${text}</span>
 <span class="agent">${runtime}</span><span class="mini">${miniProgress(job)}</span></a>`;
}
function updateRows() {
	const { screen } = route();
	const needle = query.trim().toLocaleLowerCase();
	const focusedGroup = ["running", "failed"].includes(screen);
	const visible = overview.objectives.filter(
		(j) =>
			(screen === "all" ||
				group(j) === screen ||
				(screen === "done" && j.status === "done") ||
				(screen === "running" && isInProgress(j)) ||
				(screen === "failed" && j.phase === "needs_attention")) &&
			(!agent || j.ownerRuntime === agent) &&
			`${j.id} ${j.title} ${queueSignal(j, screen)}`
				.toLocaleLowerCase()
				.includes(needle),
	);
	$("#count").textContent = visible.length;
	const sections = Object.entries(groups).map(([key, label]) => {
		const jobs = visible
			.filter((j) => (focusedGroup ? key === screen : group(j) === key))
			.sort((a, b) => newestFirst(a, b, key));
		if (!jobs.length) return "";
		const heading = `${statusIcon(key)}${label}<small>${jobs.length}</small>`;
		const rows = jobs.map((job) => queueRow(job, screen)).join("");
		if (screen !== "all")
			return `<div class="group ${key}">${heading}</div>${rows}`;
		return `<details data-objective-group="${key}"${collapsedGroups.has(key) ? "" : " open"}>
			<summary class="group ${key}" id="group-${key}">${heading}${icon("caret-down", "group-toggle")}</summary>${rows}
		</details>`;
	});
	const html =
		sections.join("") ||
		`<p class="empty">${overview.objectives.length ? "No objectives match this view." : "The queue is empty. Choose New request to get started."}</p>`;
	if (html !== lastRows || !$("#rows").childElementCount) {
		$("#rows").innerHTML = html;
		lastRows = html;
	}
}
function focusSelector(element) {
	if (element.id) return `#${CSS.escape(element.id)}`;
	const scope = element.parentElement.closest("[id]");
	const attributes = ["data-action", "data-id", "data-retry", "href"]
		.filter((name) => element.hasAttribute(name))
		.map((name) => `[${name}="${CSS.escape(element.getAttribute(name))}"]`)
		.join("");
	return `#${CSS.escape(scope.id)} ${element.localName}${attributes}`;
}
function triageOutcome(request, plans) {
	const { route, triage, objective } = request;
	if (!route)
		return triage?.terminal ? "<p>Kiros is reviewing your request.</p>" : "";
	const detail = (label, value) => `<p><b>${label}</b> ${esc(value)}</p>`;
	switch (route.kind) {
		case "available":
			return (
				detail("How to use it", route.demonstration) +
				"<p>No implementation is needed.</p>"
			);
		case "existing":
			return `<p><a href="${href(route.objective)}">Read related work and its latest result</a></p>`;
		case "reproduced":
			return (
				detail("Observed failure", route.scenario) +
				detail("Regression check", route.regressionCheck) +
				(objective
					? `<p><a href="${href(objective)}">Open the queued fix</a></p>`
					: "")
			);
		case "unreproduced":
			return (
				detail("Reproduction report", route.report) +
				"<p>Keep this report open for new evidence.</p>"
			);
		case "decision": {
			const pending = blockingDecisions(overview.items).find(
				(entry) => entry.objective === triage?.objective,
			);
			const destination = pending
				? `#inbox?decision=${encodeURIComponent(pending.ref)}`
				: "#inbox";
			return (
				detail("Question", route.question) +
				`<ul>${route.options.map((value) => `<li>${esc(value)}</li>`).join("")}</ul><p><a href="${destination}">Open inbox to answer</a></p>`
			);
		}
		case "prototype":
			return (
				detail("Experiment", route.question) +
				"<p>The triage agent can try a change, undo it and update its recommendation.</p>"
			);
		case "objective":
			return (
				detail("Acceptance criteria", route.acceptance) +
				(objective
					? `<p><a href="${href(objective)}">Open objective</a></p>`
					: "")
			);
		case "initiative":
			return plans.some(
				(plan) =>
					plan.revisions[0].graph.title.trim() === route.proposal.trim(),
			)
				? ""
				: detail("Suggested plan", route.proposal);
		default:
			return "";
	}
}

const requestHref = (id) => `#request/${encodeURIComponent(id)}`;
const planHref = (id) => `#initiative/${encodeURIComponent(id)}`;

const outcomeLabels = {
	available: "Answer available",
	existing: "Related work",
	reproduced: "Fix identified",
	unreproduced: "Investigation report",
	decision: "Needs your answer",
	prototype: "Experiment proposed",
	objective: "Objective created",
	initiative: "Plan proposed",
};

function needsPlanReview(plan) {
	return !plan.revisions[0].approval;
}

function requestStatus(request, plans) {
	if (plans.length)
		return plans.some(needsPlanReview)
			? "Plan awaiting approval"
			: "Plan approved";
	return (
		outcomeLabels[request.route?.kind] ??
		(request.triage?.terminal ? "Reviewing request" : "Awaiting triage")
	);
}

function requestDetail(request, plans, dispatch) {
	const { triage, route } = request;
	const blocked = dispatch.tickets.find(
		(ticket) => ticket.objective === triage?.objective,
	)?.blocked;
	return `<section class="initiative-page request-page">
		<a class="back" href="#requests">${icon("arrow-left")}All requests</a>
		<header class="request-header">
			<h1>${esc(messageTitle(request.text))}</h1>
			<p>${requestStatus(request, plans)}</p>
		</header>
		<section class="request-result" aria-labelledby="request-result">
			<h2 id="request-result">Outcome</h2>
			${triageOutcome(request, plans)}
			${plans
				.map(
					(plan) => `<article class="request-plan">
				<h3>${esc(plan.revisions[0].graph.title)}</h3>
				<p>${plan.revisions[0].graph.members.length} objectives · ${needsPlanReview(plan) ? "Awaiting approval" : "Approved plan"}</p>
				<a class="btn" href="${planHref(plan.id)}">${needsPlanReview(plan) ? "Review plan" : "Open plan"}</a>
			</article>`,
				)
				.join("")}
			${blocked ? `<p class="plan-blocker">${esc(blocked)}</p>` : ""}
			${
				!route && !triage?.terminal
					? `<form class="initiative-form" data-launch-triage="${esc(request.id)}">
				<label>Triage runtime <select name="runtime"><option value="codex" ${triage?.runtime !== "claude" ? "selected" : ""}>Codex</option><option value="claude" ${triage?.runtime === "claude" ? "selected" : ""}>Claude</option></select></label>
				<label><input name="authorizeWork" type="checkbox" ${triage?.authorizeWork ? "checked" : ""}> Allow one owner to start work if the request is simple</label>
				<button class="btn" type="submit">Start triage</button></form>`
					: ""
			}
		</section>
		<h2>Original request</h2>
		<p class="message-text">${attachedMessage(request.text, request.files)}</p>
		${attachedFiles(request.files)}
		${
			route || triage
				? `<details id="request-evidence">
			<summary>Evidence and triage details</summary>
			${route ? `<p>${esc(route.rationale)}</p><ul>${route.evidence.map((line) => `<li>${esc(line)}</li>`).join("")}</ul>` : ""}
			${triage ? `<a href="${href(triage.objective)}">Open triage session</a>` : ""}
		</details>`
				: ""
		}
	</section>`;
}

function requestsView(data, { requestId, planId, pendingPlans }) {
	if (!data) return '<p class="empty" role="status">Loading requests…</p>';
	const { plans, requests, current, dispatch } = data;
	if (planId) {
		const request = requests.find(({ id }) => id === current.request);
		return planView(current, request, request && requestHref(request.id));
	}
	if (requestId) {
		const request = requests.find(({ id }) => id === requestId);
		return request
			? requestDetail(
					request,
					plans.filter((plan) => plan.request === requestId),
					dispatch,
				)
			: '<p class="empty">This request is unavailable. <a href="#requests">Back to Requests</a></p>';
	}
	const requestIds = new Set(requests.map(({ id }) => id));
	const byRequest = new Map();
	const standalone = [];
	for (const plan of plans) {
		if (!requestIds.has(plan.request)) {
			standalone.push(plan);
			continue;
		}
		const linked = byRequest.get(plan.request) ?? [];
		linked.push(plan);
		byRequest.set(plan.request, linked);
	}
	const rows = [
		...requests.map((request) => {
			const linked = byRequest.get(request.id) ?? [];
			return {
				path: requestHref(request.id),
				title: messageTitle(request.text),
				status: requestStatus(request, linked),
				pending: linked.some(needsPlanReview),
			};
		}),
		...standalone.map((plan) => ({
			path: planHref(plan.id),
			title: plan.revisions[0].graph.title,
			status: needsPlanReview(plan)
				? "Plan awaiting approval"
				: "Plan approved",
			pending: needsPlanReview(plan),
		})),
	].filter((row) => !pendingPlans || row.pending);
	return `<section class="initiative-page request-page">
		<header class="request-header">
			<div><h1>${pendingPlans ? "Plans awaiting approval" : "Requests"}</h1>
				${pendingPlans ? '<a href="#requests">All requests</a>' : ""}
			</div>
			<button class="btn primary" data-action="new">${icon("plus")}New request</button>
		</header>
		${
			rows.length
				? `<ul class="request-list">${rows.map((row) => `<li><a href="${row.path}"><strong>${esc(row.title)}</strong><small>${row.status}</small>${icon("arrow-right")}</a></li>`).join("")}</ul>`
				: `<p>${pendingPlans ? "No plans are waiting for approval." : "No requests yet. Choose New request to get started."}</p>`
		}
	</section>`;
}

function render() {
	const page = route();
	const { screen, id, decision } = page;
	const view = $("#view");
	const rowsBefore = $("#rows");
	const queueOffset = lastContent && rowsBefore?.scrollTop;
	const active = document.activeElement;
	const focus = lastContent && view.contains(active) && focusSelector(active);
	const occurrence = focus
		? [...view.querySelectorAll(focus)].indexOf(active)
		: -1;
	const scroll = new Map();
	if (focus) {
		for (const selector of [".review-text", "pre"]) {
			const pane = active.closest(selector);
			if (pane && (pane.scrollLeft || pane.scrollTop))
				scroll.set(selector, [pane.scrollLeft, pane.scrollTop]);
		}
	}
	updateNav();
	$("#path").textContent =
		(overview.project || "Factory") +
		" / " +
		(screen === "objective" ? id : pages[screen] || "Work queue");
	document.title = `${
		screen === "objective"
			? objective?.title || id
			: pages[screen] || groups[screen] || "Factory"
	} · Kiros`;
	let html;
	if (screen === "objective") {
		html =
			objective?.id === id
				? objectiveView(objective, {
						objectives: overview.objectives,
						workerList,
						filter: stepFilter,
						step: selectedStep,
						review,
					})
				: `<p class="empty" role="status">${icon("circle-notch", "spin inline-spinner")}Loading objective…</p>`;
	} else if (screen === "requests") {
		html = requestsView(orchestration, page);
	} else if (screen === "inbox") {
		html = inboxView(overview.items, overview.objectives);
	} else if (screen === "home") {
		html = homeView();
	} else if (screen === "settings") {
		html = settingsView() + projectRulesView(projectRules);
	} else {
		html = toolbar(screen);
	}
	if (html !== lastContent) {
		// Keep an active queue filter editable when only the data changes.
		if (
			!lastContent ||
			screen === "objective" ||
			Object.hasOwn(pages, screen) ||
			!$("#query") ||
			(document.activeElement !== $("#query") &&
				!document.querySelector('.toolbar [aria-expanded="true"]'))
		) {
			const viewScroll =
				(screen === "objective" || screen === "requests") && lastContent
					? ["#view", ".detailHead", "#objective-body"].map((selector) => [
							selector,
							$(selector)?.scrollTop,
						])
					: [];
			const expanded = new Set(
				lastContent
					? Array.from(view.querySelectorAll("details[open]"), (el) => el.id)
					: [],
			);
			const draft = view.querySelector("#initiative-edit[open] form");
			const authorization = view.querySelector(
				'[data-initiative-action="initiative.begin"]',
			);
			const correction = view.querySelector(
				'[data-initiative-action="initiative.correct"]',
			);
			view.innerHTML = html;
			const nextAuthorization = view.querySelector(
				'[data-initiative-action="initiative.begin"]',
			);
			if (
				authorization &&
				nextAuthorization &&
				["id", "revision", "qaCommands"].every(
					(key) =>
						authorization.dataset[key] === nextAuthorization.dataset[key],
				) &&
				Boolean(authorization.elements.evidence) ===
					Boolean(nextAuthorization.elements.evidence)
			) {
				if (authorization.elements.evidence)
					nextAuthorization.elements.evidence.value =
						authorization.elements.evidence.value;
				for (const name of [
					"authorizeMembers",
					"authorizeReviews",
					"authorizeQa",
				]) {
					const previous = authorization.elements[name];
					const input = nextAuthorization.elements[name];
					if (
						previous.defaultChecked === input.defaultChecked &&
						!input.disabled
					)
						input.checked = previous.checked;
				}
				nextAuthorization.elements.runtime.value =
					authorization.elements.runtime.value;
			}
			const nextCorrection = view.querySelector(
				'[data-initiative-action="initiative.correct"]',
			);
			if (
				nextCorrection &&
				correction &&
				["id", "revision", "attempt"].every(
					(key) => nextCorrection.dataset[key] === correction.dataset[key],
				)
			) {
				nextCorrection.replaceWith(correction);
			} else {
				correctionAttachments.get(correction)?.dispose();
				if (nextCorrection) {
					const host = document.createElement("div");
					nextCorrection.querySelector("button").before(host);
					correctionAttachments.set(
						nextCorrection,
						attachmentPicker(host, nextCorrection),
					);
				}
			}
			const editor = view.querySelector("#initiative-edit form");
			if (
				editor &&
				draft &&
				editor.dataset.id === draft.dataset.id &&
				editor.dataset.revision === draft.dataset.revision
			) {
				editor.replaceWith(draft);
			} else bindProposal(editor);
			for (const details of view.querySelectorAll("details"))
				if (expanded.has(details.id)) details.open = true;
			bindObjectiveIntent(view);
			for (const [selector, top] of viewScroll)
				if (top) $(selector)?.scrollTo({ top });
			lastContent = html;
		}
	}

	if (screen === "settings") $("#escalation-sounds").checked = soundsEnabled;
	if (decision && focusedDecision !== decision) {
		const entry = document.getElementById(`entry-${decision}`);
		if (entry) {
			focusedDecision = decision;
			const heading = entry.querySelector("h3");
			heading.tabIndex = -1;
			heading.focus();
			heading.scrollIntoView({ block: "nearest" });
		}
	}
	const rows = $("#rows");
	if (rows) {
		updateRows();
		if (rows !== rowsBefore && queueOffset) rows.scrollTop = queueOffset;
	}
	if (focus && !active.isConnected) {
		const replacement = view.querySelectorAll(focus)[occurrence];
		if (!replacement) return;
		const collapsedGroup = replacement.closest(
			"[data-objective-group]:not([open])",
		);
		if (collapsedGroup && replacement.matches(".queueRow")) {
			collapsedGroup.querySelector("summary").focus();
			return;
		}
		if (active.matches(".review-text[tabindex], pre[tabindex]"))
			replacement.tabIndex = active.tabIndex;
		replacement.focus({ preventScroll: true });
		for (const [selector, [left, top]] of scroll)
			replacement.closest(selector)?.scrollTo(left, top);
	}
}
// A navigation or a more recent read supersedes every older response.
async function refresh(soundsOnly = false) {
	const version = ++requestVersion;
	const { screen, id, planId, review: pinnedReview } = route();
	reading = true;
	try {
		const overviewRead = api("web.overview").then((factory) => {
			if (version === requestVersion) observeEscalations(factory.items);
			return factory;
		});
		if (soundsOnly) {
			await overviewRead;
			return;
		}
		const [factory, detail, sessions, rules, initiativeData] =
			await Promise.all([
				overviewRead,
				screen === "objective" ? api("objective.get", { id }) : null,
				screen === "objective" ? api("web.workers", { id }) : null,
				screen === "settings"
					? api("web.projectRules").catch((error) => ({ error: error.message }))
					: null,
				screen === "requests"
					? Promise.all([
							api("initiative.list"),
							api("request.list"),
							planId ? api("initiative.get", { id: planId }) : null,
							api("dispatch.status"),
						]).then(([plans, requests, current, dispatch]) => ({
							plans,
							requests,
							current,
							dispatch,
						}))
					: screen === "home"
						? api("initiative.list")
								.then((plans) => ({ plans }))
								.catch(() => null)
						: null,
			]);
		if (version !== requestVersion) return;
		const latest = detail?.results?.at(-1)?.number;
		const number = detail?.results.some(
			(result) => result.number === pinnedReview,
		)
			? pinnedReview
			: latest;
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
		projectRules = rules;
		orchestration = initiativeData;
		if (detail && objective?.id !== id) rememberObjective(id);
		objective = detail;
		workerList = sessions;
		review = saved;
		$("#network").hidden = true;
		render();
		restoreUpdatedView();
	} catch (error) {
		if (soundsOnly || version !== requestVersion) return;
		if (screen === "objective" && error.message === "Unknown objective.") {
			recent.delete(id);
			location.hash = "#all";
			tell("This objective is no longer available.");
			return;
		}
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
function openDialog(title, mode, description = "") {
	modal.dataset.mode = mode;
	modal.setAttribute("role", mode === "confirm" ? "alertdialog" : "dialog");
	$("#modalTitle").textContent = title;
	$("#description").textContent = description;
	$("#description").hidden = !description;
	if (description) modal.setAttribute("aria-describedby", "description");
	else modal.removeAttribute("aria-describedby");
	$("#formError").hidden = true;
	$("#form footer").hidden = mode === "search";
	if (!modal.open) modal.showModal();
}
function fieldControl(field) {
	const name = esc(field.name);
	const label = esc(field.label);
	const id = (field.type === "select" ? "select-" : "field-") + name;
	const attrs = `id="${id}" name="${name}" ${field.required ? "required" : ""}`;
	let control;
	if (field.type === "select") {
		const placeholder = field.options.find((item) => item.value === "")?.label;
		const options = field.options.filter((item) => item.value !== "");
		control = selectControl({
			...field,
			options,
			placeholder,
			value: field.value ?? (placeholder ? "" : options[0]?.value),
		});
	} else if (field.type === "textarea") {
		control = `<textarea ${attrs}>\n${esc(field.value)}</textarea>`;
	} else {
		control = `<input type="text" ${attrs} value="${esc(field.value)}">`;
	}
	return `<div class="field"${field.required ? ` data-required="${name}"` : ""}><label for="${id}">${label}</label>${control}<p id="error-${name}" class="field-error" hidden></p></div>`;
}
// Older browsers need an explicit height to follow wrapped or prefilled text.
function fitTextarea(field) {
	const border = field.offsetHeight - field.clientHeight;
	const scrollTop = field.scrollTop;
	field.style.height = "auto";
	field.style.height = `${field.scrollHeight + border}px`;
	field.scrollTop = scrollTop;
}
const needsTextareaSizing = !CSS.supports("field-sizing", "content");
function fitOpenTextareas() {
	if (needsTextareaSizing && modal.open)
		modal.querySelectorAll("textarea").forEach(fitTextarea);
}
if (needsTextareaSizing) {
	modal.addEventListener("input", ({ target }) => {
		if (target instanceof HTMLTextAreaElement) fitTextarea(target);
	});
	window.addEventListener("resize", fitOpenTextareas);
}
let dialogAttachments;
const correctionAttachments = new WeakMap();
function form(config, callback) {
	dialogAttachments?.dispose();
	dialogAttachments = null;
	submitForm = callback;
	const confirmation = !config.fields.length;
	$("#fields").innerHTML = config.fields.map(fieldControl).join("");
	$("#fields").hidden = confirmation;
	if (config.attach)
		dialogAttachments = attachmentPicker(
			$("#fields"),
			$("#form"),
			config.attachmentEntries,
		);
	$("#ok").textContent = config.submit || "Save";
	openDialog(
		config.title,
		confirmation ? "confirm" : "form",
		config.description,
	);
	fitOpenTextareas();
	const first = $("#fields").querySelector(
		'[contenteditable],textarea:not([hidden]),button,input:not([type="hidden"]):not([hidden])',
	);
	(first || $("#cancel")).focus();
}
function prerequisiteFields(id, optional) {
	const choices = overview.objectives
		.filter((job) => job.id !== id && job.status !== "stopped")
		.sort((a, b) => b.createdOrder - a.createdOrder)
		.map((job) => ({ value: job.id, label: job.title || job.id }));
	if (optional && !choices.length) return [];
	if (optional) choices.unshift({ value: "", label: "None" });
	return [
		{
			name: "parent",
			label: "Wait for objective",
			type: "select",
			required: !optional,
			options: choices,
		},
		{
			name: "condition",
			label: "Start after",
			type: "select",
			options: Object.entries(conditions).map(([value, label]) => ({
				value,
				label,
			})),
		},
	];
}
async function launchRequest(id, { runtime, authorizeWork }) {
	const { launch, triage } = await api("request.launch", {
		id,
		runtime,
		authorizeWork,
	});
	return (
		launch?.blocked ??
		(launch?.owner || triage?.terminal
			? "Triage started."
			: "Request saved. Triage is queued.")
	);
}

function newRequest() {
	const id = crypto.randomUUID();
	const draft = {
		text: "",
		files: [],
		triage: { runtime: "codex", authorizeWork: true },
		objective: {},
	};

	function show(mode) {
		const direct = mode === "objective";
		const fields = direct
			? prerequisiteFields(id, true).map((field) => ({
					...field,
					value: draft.objective[field.name],
				}))
			: [
					{
						name: "runtime",
						label: "Triage runtime",
						type: "select",
						value: draft.triage.runtime,
						options: Object.entries(names).map(([value, label]) => ({
							value,
							label,
						})),
					},
				];
		form(
			{
				title: "New request",
				description: direct
					? "Add an objective to the queue. You can start it later."
					: "Kiros checks your request and proposes the next step.",
				attach: true,
				attachmentEntries: draft.files,
				fields: [
					{
						name: "text",
						label: "Request",
						type: "textarea",
						value: draft.text,
						required: true,
					},
					...fields,
				],
				submit: direct ? "Add to queue" : "Submit request",
			},
			async ({ parent, condition, runtime, fileIds }, data) => {
				const text = String(data.get("text") ?? "");
				if (direct) {
					const row = await api("objective.add", {
						id,
						intent: text,
						fileIds,
						waitsFor: parent ? [{ id: parent, when: condition }] : [],
					});
					location.hash = href(row.id);
					return "Objective queued.";
				}
				await api("request.submit", { id, text, fileIds });
				location.hash = requestHref(id);
				try {
					return await launchRequest(id, {
						runtime,
						authorizeWork: data.has("authorizeWork"),
					});
				} catch (error) {
					return `Request saved. ${error.message}`;
				}
			},
		);
		const switchButton = `<button class="btn" type="button" id="switch-request-mode">${direct ? "Back to triage" : "Direct objective"}</button>`;
		const authorization = direct
			? ""
			: `<label class="request-authorization"><input name="authorizeWork" type="checkbox" ${draft.triage.authorizeWork ? "checked" : ""}> Start work automatically after triage</label>`;
		const options = direct
			? `<div>${switchButton}</div>`
			: `<details class="request-options"><summary>Advanced options</summary>${switchButton}</details>`;
		$("#fields").insertAdjacentHTML(
			"beforeend",
			`${authorization}${direct ? "" : '<p class="fine">Kiros can start one objective. You still need to approve plans for initiatives.</p>'}${options}`,
		);
		if (!direct)
			$(".request-options summary").after(
				$("#select-runtime").closest(".field"),
			);
		$("#field-text").dataset.placeholder =
			"Describe an issue, idea, or complete spec";
		$("#switch-request-mode").onclick = () => {
			if (busy) return;
			const data = new FormData($("#form"));
			const { text, ...values } = Object.fromEntries(data);
			draft.text = text;
			draft[mode] = { ...values, authorizeWork: data.has("authorizeWork") };
			show(direct ? "triage" : "objective");
		};
	}
	show("triage");
}
async function askWorker(id, entry) {
	const { owner } = await api("objective.get", { id });
	if (!owner) throw Error("No worker assigned.");
	if (modal.open) return;
	const history = [];
	const files = new Map();
	form(
		{
			title: `Ask ${names[owner.runtime]} · ${owner.address ?? "Starting"}`,
			description: `${entry ? `${entry.text}\n\n` : ""}This private chat uses a copy of the worker’s conversation. Your questions leave the main session and pending decisions unchanged. Closing the chat clears it.`,
			fields: [
				{
					name: "question",
					label: "Your question",
					type: "textarea",
					required: true,
				},
			],
			submit: "Ask",
			attach: true,
		},
		async ({ question }) => {
			const attachments = dialogAttachments.files();
			const { answer } = await api("web.clarify", {
				id,
				owner: owner.token,
				ref: entry?.ref,
				revision: entry?.revision,
				question,
				...chatAttachments(history.slice(-10), attachments, files),
			});
			for (const file of attachments) files.set(file.id, file);
			dialogAttachments.clear();
			history.push(question, answer.slice(0, 12000));
			const turn = document.createElement("div");
			turn.className = "inbox-copy";
			const prompt = document.createElement("strong");
			prompt.className = "message-text";
			prompt.innerHTML = attachedMessage(question, attachments);
			const response = document.createElement("p");
			response.textContent = answer;
			turn.append(prompt, response);
			$("#field-question").closest(".field").before(turn);
			const { field, editor } = dialogAttachments.editors[0];
			field.value = "";
			dialogAttachments.editors[0].load();
			editor.focus();
			editor.scrollIntoView({ block: "nearest" });
			return false;
		},
	);
	$("#cancel").textContent = "Close";
	modal.addEventListener(
		"close",
		() => {
			$("#cancel").textContent = "Cancel";
		},
		{ once: true },
	);
}
function objectiveAction(action, retry, index) {
	const id = objective.id,
		number = review?.number;
	if (action === "hold") {
		const key = crypto.randomUUID();
		form(
			{
				title: "Wait for my input",
				description: "Blocks work until you answer this question in the inbox.",
				fields: [
					{
						name: "text",
						label: "What do you need to provide?",
						type: "textarea",
						required: true,
					},
				],
				submit: "Wait for input",
			},
			async ({ text }) => {
				await api("web.waitForInput", { id, key, text });
				return "Waiting for your answer.";
			},
		);
	} else if (action === "depend" || action === "remove-dependency") {
		const previous = objective.gate.waitsFor;
		const adding = action === "depend";
		const fields = adding ? prerequisiteFields(id, false) : [];
		if (adding && !fields[0].options.length)
			return tell("No other objectives available.");
		form(
			{
				title: adding ? "Add prerequisite" : "Remove prerequisite?",
				description: adding
					? "Kiros waits for all prerequisites before starting this objective."
					: previous[index].id,
				fields,
				submit: adding ? "Add" : "Remove",
			},
			async ({ parent, condition }) => {
				const waitsFor = adding
					? [...previous, { id: parent, when: condition }]
					: previous.filter((_, i) => i !== Number(index));
				await api("objective.dependencies", { id, previous, waitsFor });
				return "Prerequisites updated.";
			},
		);
	} else if (action === "stop" || action === "delete") {
		const deleting = action === "delete";
		form(
			{
				title: deleting ? "Delete objective?" : "Stop objective?",
				description: deleting
					? `Remove "${objective.title}" and its history from Kiros. This cannot be undone. Kiros ends any remaining owner session and keeps the checkout on disk.`
					: `Stop "${objective.title}" and end its Kiros owner session. You can still read its history and reviews. A stopped objective cannot resume.`,
				fields: [],
				submit: deleting ? "Delete objective" : "Stop objective",
			},
			async () => {
				await api(deleting ? "objective.delete" : "objective.stop", { id });
				if (deleting) {
					recent.delete(id);
					location.hash = "#all";
					return "Objective deleted.";
				}
				return "Objective stopped.";
			},
		);
	} else if (action === "complete") {
		form(
			{
				title: "Mark objective as done?",
				description: `Accept review ${number} and mark the objective complete. Publishing and merging the pull request are separate actions.`,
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
				description:
					"Add background for the agents. Any pending decisions stay open.",
				fields: [
					{
						name: "text",
						label: "Context for the agents",
						type: "textarea",
						required: true,
					},
				],
				submit: "Save context",
				attach: true,
			},
			async ({ text, fileIds }) => {
				const updated = await api("objective.context", { id, text, fileIds });
				return updated.inbox.some(
					(entry) => entry.kind === "decision" && entry.status === "pending",
				)
					? "Context saved. Open decisions still need an answer."
					: "Context saved.";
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
				description: `Kiros will link this request to review ${number}.`,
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
				attach: true,
			},
			async ({ text, fileIds }) => {
				const result = await api("objective.followUp", {
					id,
					review: number,
					text,
					fileIds,
				});
				if (result.dispatch === "sent") return "Follow-up sent to the agent.";
				return (
					result.reason ||
					(result.dispatch === "unconfirmed"
						? "Kiros could not confirm delivery. Check the agent’s terminal."
						: "Kiros saved the follow-up but has not sent it yet.")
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
	dialogAttachments?.dispose();
	dialogAttachments = null;
	submitForm = null;
	const hits = overview.objectives.map((job) => {
		const state = group(job);
		const label = state === "failed" ? "Verification failed" : groups[state];
		return `<a class="hit" role="option" aria-selected="false" href="${href(job.id)}" data-filter="${esc(`${job.title} ${job.id}`)}">${statusIcon(state)}<span>${esc(job.title)}<small>${esc(job.id)} · ${label}</small></span><span class="return-key" aria-hidden="true">↵</span></a>`;
	});
	$("#fields").hidden = false;
	$("#fields").innerHTML =
		`<div class="command"><header class="command-search">${icon("magnifying-glass")}
		<input id="lookup" type="text" role="combobox" autocomplete="off" aria-label="Search objectives" aria-controls="search-results" aria-expanded="true" placeholder="Search by title, ID, or command">
		<button class="command-close" type="button" aria-label="Close search"><kbd>Esc</kbd></button></header>
		<div id="search-results" class="searchHits" role="listbox" aria-label="Commands and objectives"><button class="hit" role="option" aria-selected="false" type="button" data-action="new" data-filter="New request" data-keep-command-open>${icon("plus")}<span>New request</span><span class="return-key" aria-hidden="true">↵</span></button>${hits.join("")}</div>
		<p class="search-empty" role="status">No matching objectives.</p><div class="command-hints"><span><kbd>↑ ↓</kbd> Navigate</span><span><kbd>↵</kbd> Open</span></div></div>`;
	openDialog("Search objectives", "search");
	$(".command-close").onclick = () => modal.close();
	$("#lookup").focus();
}
function validateFields(data) {
	for (const field of $("#fields").querySelectorAll("[data-required]")) {
		const name = field.dataset.required;
		if (String(data.get(name) ?? "").trim()) continue;
		const control = field.querySelector(
			'[contenteditable],button,textarea:not([hidden]),input:not([type="hidden"])',
		);
		const error = field.querySelector(".field-error");
		error.textContent = control.matches("button")
			? "Choose an option to continue."
			: "This field is required.";
		error.hidden = false;
		control.setAttribute("aria-invalid", "true");
		control.setAttribute("aria-describedby", error.id);
		control.focus();
		return false;
	}
	return true;
}
function clearFieldError(event) {
	const field = event.target.closest(".field");
	const control = field?.querySelector('[aria-invalid="true"]');
	if (control) {
		control.removeAttribute("aria-invalid");
		control.removeAttribute("aria-describedby");
		field.querySelector(".field-error").hidden = true;
	}
}
$("#fields").addEventListener("input", clearFieldError);
$("#fields").addEventListener("change", clearFieldError);
$("#fields").addEventListener("messageinput", clearFieldError);
$("#form").onsubmit = async (event) => {
	event.preventDefault();
	if (busy) return;
	if (!submitForm) return;
	if (!validateFields(new FormData($("#form")))) return;
	busy = true;
	$("#ok").setAttribute("aria-busy", "true");
	$("#ok").disabled = true;
	$("#cancel").disabled = true;
	$("#formError").hidden = true;
	try {
		dialogAttachments?.lock(true);
		const ids = await dialogAttachments?.upload();
		const data = new FormData($("#form"));
		const values = Object.fromEntries(
			Array.from(data, ([key, value]) => [key, String(value).trim()]),
		);
		if (ids?.length) values.fileIds = ids;
		const receipt = await submitForm(values, data);
		if (receipt === false) return;
		modal.close();
		tell(receipt || "Saved.");
		await refresh();
	} catch (error) {
		$("#formError").textContent = error.message;
		$("#formError").hidden = false;
		if (sidebarAfterSubmit) tell(error.message);
	} finally {
		busy = false;
		dialogAttachments?.lock(false);
		if (
			modal.open &&
			$("#formError").hidden &&
			dialogAttachments?.editors[0]?.field.name === "question"
		)
			dialogAttachments.editors[0].editor.focus();
		$("#ok").removeAttribute("aria-busy");
		$("#ok").disabled = false;
		$("#cancel").disabled = false;
		if (sidebarAfterSubmit) {
			sidebarAfterSubmit = false;
			focusSidebar();
		}
	}
};
modal.addEventListener("close", () => {
	if (!modal.open) {
		dialogAttachments?.dispose();
		dialogAttachments = null;
	}
});
modal.addEventListener("cancel", (e) => {
	if (busy) e.preventDefault();
});
let backdropPress = false;
modal.addEventListener("pointerdown", (e) => {
	backdropPress = e.target === modal;
});
modal.addEventListener("click", (e) => {
	if (!busy && backdropPress && e.target === modal) modal.close();
	backdropPress = false;
});
$("#cancel").onclick = () => modal.close();
$("#menu").innerHTML = icon("sidebar-simple");
function toggleMenu(show) {
	document.body.classList.toggle("menu", show);
	$("#menu").setAttribute("aria-expanded", String(show));
}
function focusSidebar() {
	if (busy && modal.open) {
		sidebarAfterSubmit = true;
		return;
	}
	$('.select > [aria-expanded="true"]')?.closest(".select").close(false);
	if (modal.open) modal.close();
	if ($("#menu").checkVisibility()) toggleMenu(true);
	($('#nav [aria-current="page"]') || $("#nav a") || $("#rail a")).focus();
}
$("#menu").onclick = () =>
	toggleMenu(!document.body.classList.contains("menu"));
$("#search").innerHTML =
	`${icon("magnifying-glass")}<span>Search</span><kbd>⌘ K</kbd>`;
$("#search").onclick = search;
document.addEventListener("keydown", (e) => {
	if (soundsEnabled && e.isTrusted) unlockSound();
});
installKeyboard({
	search,
	newRequest,
	focusSidebar,
	toggleMenu,
	openHelp() {
		submitForm = null;
		$("#fields").hidden = false;
		$("#fields").replaceChildren(
			$("#shortcutReference").content.cloneNode(true),
		);
		openDialog("Keyboard shortcuts", "shortcuts");
		$("#form footer").hidden = true;
		const close = $("#fields [data-close]");
		close.onclick = () => modal.close();
		close.focus();
		return $("#singleKeys");
	},
});
async function initiativeAction(form) {
	const { id, revision, request, initiativeAction: method } = form.dataset;
	const attachments = correctionAttachments.get(form);
	let fileIds;
	try {
		attachments?.lock(true);
		fileIds = await attachments?.upload();
	} finally {
		attachments?.lock(false);
	}
	const values = Object.fromEntries(new FormData(form));
	const params = { id, revision: Number(revision) };
	if (method === "initiative.begin")
		Object.assign(params, {
			evidence: values.evidence,
			runtime: values.runtime,
			authorizeMembers: form.elements.authorizeMembers.checked,
			authorizeReviews: form.elements.authorizeReviews.checked,
			authorizeQa: form.elements.authorizeQa.checked,
			qaCommands: JSON.parse(form.dataset.qaCommands),
		});
	if (method === "initiative.correct")
		Object.assign(params, {
			attempt: Number(form.dataset.attempt),
			member: values.member,
			correction: values.correction,
			...(fileIds?.length && { fileIds }),
			launch: true,
		});
	if (method === "initiative.propose")
		Object.assign(params, {
			request,
			graph: readProposal(form, orchestration.current.revisions[0].graph),
		});
	const result = await api(method, params);
	if (result.launch?.blocked) tell(result.launch.blocked);
	else if (method === "initiative.qa")
		tell(
			result.closed
				? "Verified on target."
				: "Target QA did not close the initiative.",
		);
	else
		tell(
			method === "initiative.propose"
				? "Proposal saved."
				: "Coordinator launch approved.",
		);
}

document.addEventListener("submit", async (event) => {
	const form = event.target;
	if (!form.matches("[data-launch-triage], [data-initiative-action]")) return;
	event.preventDefault();
	if (busy) return;
	busy = true;
	const submitter = event.submitter;
	submitter.disabled = true;
	const id = form.dataset.launchTriage;
	try {
		if (form.dataset.initiativeAction) {
			await initiativeAction(form);
			return;
		}
		tell(
			await launchRequest(id, {
				runtime: form.elements.runtime.value,
				authorizeWork: form.elements.authorizeWork.checked,
			}),
		);
	} catch (error) {
		tell(error.message);
	} finally {
		submitter.disabled = false;
		busy = false;
		await refresh();
		document.getElementById(`request-${id}`)?.setAttribute("open", "");
	}
});

document.addEventListener("input", (e) => {
	if (e.target.id === "query") {
		query = e.target.value;
		updateRows();
	}
});
document.addEventListener("change", (e) => {
	if (e.target.id === "escalation-sounds") {
		if (!setSoundsEnabled(e.target.checked))
			tell("Your browser could only save this setting for this tab.");
		if (soundsEnabled)
			unlockSound().then((ready) => {
				if (!ready)
					tell("Sound is unavailable. Check your browser’s audio settings.");
			});
	}
	if (e.target.matches('.select[data-name="owner"]')) {
		agent = e.detail.value;
		updateRows();
	}
});
document.addEventListener("click", (event) => {
	if (soundsEnabled && event.isTrusted) unlockSound();
	if (event.target.closest(".skip")) {
		event.preventDefault();
		$("#view").focus();
		return;
	}
	if (event.target.closest("a.hit")) modal.close();
	if (event.target.closest("#rail a")) {
		toggleMenu(false);
		if (event.detail === 0) $("#view").focus();
	}
	const summary = event.target.closest("summary.group");
	if (summary) {
		const {
			open,
			dataset: { objectiveGroup },
		} = summary.parentElement;
		if (open) collapsedGroups.add(objectiveGroup);
		else collapsedGroups.delete(objectiveGroup);
	}
	const button = event.target.closest("[data-action]");
	if (!button) return;
	const { action, id } = button.dataset;
	if (action === "test-sound") {
		testSound().then((played) => {
			if (!played)
				tell("Sound is unavailable. Check your browser’s audio settings.");
		});
	} else if (action.startsWith("project-")) {
		projectRulesAction(action, id, {
			api,
			form,
			rules: projectRules,
			isCurrent: () => route().screen === "settings" && !modal.open,
		}).catch((error) => tell(error.message));
	} else if (action === "new") newRequest();
	else if (action === "queue") location.hash = "#all";
	else if (action === "show-plan-controls") {
		const controls = $("#plan-controls");
		controls.open = true;
		controls.querySelector("summary").focus();
	} else if (action.startsWith("inbox-")) {
		const entry =
			overview.items.find((i) => i.ref === id) ||
			objective?.inbox.find((i) => i.ref === id);
		if (entry && action === "inbox-clarify")
			askWorker(entry.objective, entry).catch((error) => tell(error.message));
		else if (entry) inboxAction(action, entry, { api, form });
	} else if (objective) {
		if (action === "ask-worker")
			askWorker(objective.id).catch((error) => tell(error.message));
		else if (action === "worker") {
			const session = workerList.sessions.find((s) => s.key === id);
			if (session) {
				submitForm = null;
				openWorkerTerminal(session, objective.id, { api, modal, openDialog });
			}
		} else if (action === "filter") {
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
			history.pushState(null, "", href(objective.id, Number(id)));
			refresh();
		} else if (action === "copy-review-link" && review?.htmlPath) {
			navigator.clipboard
				.writeText(new URL(review.htmlPath, location.href).href)
				.then(() => tell("Review link copied."))
				.catch(() => tell("Couldn’t copy the review link."));
		} else if (action === "patch" && review) downloadPatch(objective, review);
		else objectiveAction(action, button.dataset.retry === "true", id);
	}
});
window.addEventListener("hashchange", () => {
	updateView = null;
	if (modal.open && modal.dataset.mode === "terminal") modal.close();
	stepFilter = "";
	selectedStep = "";
	focusedDecision = null;
	objective = null;
	review = null;
	orchestration = null;
	lastContent = "";
	query = "";
	agent = "";
	toggleMenu(false);
	render();
	if (!route().decision) $("#view").scrollTo(0, 0);
	refresh();
});
window.addEventListener("storage", () => {
	loadSoundPreference();
	if (route().screen === "settings") render();
});
document.addEventListener("visibilitychange", () => {
	if (!document.hidden && !busy && !modal.open) refresh();
});
setInterval(() => {
	if (reading) return;
	if (!document.hidden && !busy && !modal.open) refresh();
	else if (soundsEnabled) refresh(true);
}, 6000);
refresh();
