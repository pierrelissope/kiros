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
import { bindProposal, proposalEditor, readProposal } from "./proposal.js";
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
	initiatives: "Initiatives",
};
const names = { codex: "Codex", claude: "Claude" };
let overview = { project: "", objectives: [], items: [] };
let objective = null;
let projectRules = null;
let orchestration = null;
let submittedRequest = null;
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
		return { screen: "initiatives", id: decodeURIComponent(hash.slice(11)) };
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
   ${navLink("initiatives", pages.initiatives, icon("stack"))}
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
	const attentionLinks = [];
	if (decisions.length) attentionLinks.push(["inbox", "Open inbox"]);
	if (failed.length)
		attentionLinks.push(["failed", `Verification failures (${failed.length})`]);
	const newButton = `<button type="button" class="btn primary" data-action="new">${icon("plus")}New request</button>`;
	const summary = [
		count(decisions.length, "blocking decision"),
		`${count(reviews.length, "result")} awaiting review`,
	];
	if (failed.length) summary.push(count(failed.length, "verification failure"));
	return `<div class="home">
		${
			jobs.length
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
			${homeSection("decision", "Needs you", [...decisions, ...failed], "No decisions or verification failures.", attentionLinks)}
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
function triageOutcome(request, initiative) {
	const { route, triage, objective } = request;
	if (!route)
		return triage?.terminal
			? "<p>The worker is investigating this request.</p>"
			: "<p>Choose a runtime and start triage.</p>";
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
		case "decision":
			return (
				detail("Question", route.question) +
				`<ul>${route.options.map((value) => `<li>${esc(value)}</li>`).join("")}</ul><p><a href="#inbox">Open inbox to answer</a>. Other requests can continue.</p>`
			);
		case "prototype":
			return (
				detail("Experiment", route.question) +
				"<p>The intake worker can run a reversible experiment and update this route with the result.</p>"
			);
		case "objective":
			return (
				detail("Acceptance criteria", route.acceptance) +
				(objective
					? `<p><a href="${href(objective)}">Open the queued objective</a></p>`
					: "")
			);
		case "initiative":
			return (
				detail("Proposal", route.proposal) +
				(initiative
					? `<p><a href="#initiative/${encodeURIComponent(initiative.id)}">Inspect the exact graph revision</a></p>`
					: "")
			);
		default:
			return "";
	}
}

function initiativeWork(current, revision) {
	const { members, coordinator } = current;
	const names = new Map(members.map(({ id, key }) => [id, key]));
	const completed = members.filter(({ status }) => status === "done").length;
	const work = members
		.map((member) => {
			const { id, key, gate, phase, results, owner, title } = member;
			const blocked = coordinator?.outcomes.find(
				(item) => item.objective === id,
			)?.outcome?.blocked;
			const reasons = gate.reasons.length
				? gate.reasons
				: blocked
					? [blocked]
					: [];
			const describe = (message) =>
				String(message).replace(
					/initiative-[a-f0-9]{64}/g,
					(match) => names.get(match) ?? match,
				);
			const latest = results.at(-1);
			return `<li>
			<div class="assignment-title">
				<span class="assignment-key">${esc(key)}</span>
				<a href="${href(id)}">${esc(title)}</a>
				<span class="assignment-phase">${esc(phase)}</span>
			</div>
			${owner || latest ? `<small>${esc([owner && [owner.runtime, owner.address ?? "launch pending"].join(" · "), latest && `Review ${latest.number}`].filter(Boolean).join(" · "))}</small>` : ""}
			${gate.waitsFor.length ? `<div class="assignment-dependencies">Requires ${gate.waitsFor.map((edge) => `<a href="${href(edge.id)}">${esc(names.get(edge.id) ?? edge.id)} · ${esc(conditions[edge.when] ?? edge.when)}</a>`).join(" + ")}</div>` : ""}
			${reasons.length ? `<ul class="assignment-blockers">${reasons.map((reason) => `<li>${esc(describe(reason))}</li>`).join("")}</ul>` : ""}
		</li>`;
		})
		.join("");
	return `<h2>Work in revision ${revision}</h2>
	<p>${completed} of ${members.length} objectives accepted</p>
	<ul class="initiative-members">${work}</ul>`;
}

function initiativeView(data) {
	if (!data) return '<p class="empty" role="status">Loading initiatives…</p>';
	const { initiatives, requests, current, dispatch } = data;
	const link = (id) => `#initiative/${encodeURIComponent(id)}`;
	if (current) {
		const [proposal] = current.revisions;
		const active = current.revisions.find((revision) => revision.approval);
		return `<section class="initiative-page">
			<p><a href="#initiatives">All initiatives</a></p>
			<h1>${esc(proposal.graph.title)}</h1>
			<p>Coordinator ${esc(proposal.graph.coordinator)} · Target <code>${esc(proposal.graph.target)}</code></p>
			<p>${proposal.approval ? `Approved revision ${proposal.revision}` : `Revision ${proposal.revision} awaits approval`}</p>
			${current.coordinator ? `<p><a href="${href(current.coordinator.objective)}">Open coordinator session</a> · ${esc(current.coordinator.terminal ?? "queued")} · Event ${current.coordinator.cursor}</p>` : ""}
			${active ? initiativeWork(current, active.revision) : ""}
			<form class="initiative-form" data-initiative-action="initiative.begin" data-qa-commands="${esc(JSON.stringify(current.qaPlan.commands))}" data-id="${esc(current.id)}" data-revision="${proposal.revision}">
				${proposal.approval ? "" : `<label>Approval evidence <input name="evidence" required placeholder="What are you approving?"></label>`}
				<label>Coordinator runtime <select name="runtime">
					<option value="codex" ${current.coordinator?.runtime !== "claude" ? "selected" : ""}>Codex</option>
					<option value="claude" ${current.coordinator?.runtime === "claude" ? "selected" : ""}>Claude</option>
				</select></label>
				<label><input name="authorizeMembers" type="checkbox" ${current.grant?.members ? "checked" : ""}> Authorize owners and corrections for this revision</label>
				<label><input name="authorizeReviews" type="checkbox" ${current.grant?.reviews ? "checked" : ""}> Authorize independent reviewer launches for this revision</label>
				<fieldset class="proposal-member">
					<legend>Target QA authorization</legend>
					${current.qaPlan.projectChecks.length ? `<p>Configured project checks</p><ul>${current.qaPlan.projectChecks.map((command) => `<li><code>${esc(command)}</code></li>`).join("")}</ul>` : ""}
					${current.qaPlan.scenarios.map((scenario) => `<p>${esc(scenario.criterion)}<br>Expected ${esc(scenario.expected)}<br><code>${esc(scenario.command)}</code></p>`).join("")}
					${current.qaPlan.missing.length ? `<ul>${current.qaPlan.missing.map((reason) => `<li>${esc(reason)}</li>`).join("")}</ul>` : ""}
					<label><input name="authorizeQa" type="checkbox" ${current.qaPlan.authorized ? "checked" : ""} ${current.qaPlan.missing.length ? "disabled" : ""}> Authorize these exact target QA commands for revision ${proposal.revision}</label>
				</fieldset>
				<div><button class="btn primary" type="submit">${proposal.approval ? "Start or resume coordinator" : `Approve revision ${proposal.revision} and start coordinator`}</button></div>
			</form>
			<details id="initiative-edit">
				<summary>Revise proposal</summary>
				<form class="initiative-form" data-initiative-action="initiative.propose" data-id="${esc(current.id)}" data-revision="${proposal.revision}" data-request="${esc(current.request)}">
					${proposalEditor(proposal.graph)}
					<div><button class="btn" type="submit">Save new proposal revision</button></div>
				</form>
			</details>
			${
				proposal.approval
					? `<form class="initiative-form" data-initiative-action="initiative.qa" data-id="${esc(current.id)}" data-revision="${proposal.revision}">
				<div><button class="btn" type="submit" ${current.qaPlan.authorized ? "" : "disabled"}>Verify target commit</button></div>
			</form>`
					: ""
			}

			${
				current.qa?.history.length
					? `<h2>Target QA</h2>
				<p>${current.qa.closed ? "Verified on target" : "Initiative remains open"}</p>
				${current.qa.reason ? `<p>${esc(current.qa.reason)}</p>` : ""}
				<ul>${current.qa.history
					.map(
						(
							run,
						) => `<li>${esc(run.target)} · <code>${esc(run.commitHash.slice(0, 9))}</code> · ${run.passed ? "Passed" : "Unsuccessful"}
					<ul>${run.acceptance.map((entry) => `<li>${esc(entry.criterion)} · ${entry.passed ? "Passed" : "Failed"}<p>${esc(entry.observed)}</p></li>`).join("")}</ul>
				</li>`,
					)
					.join("")}</ul>
				${
					!current.qa.history[0].passed &&
					current.qa.history[0].checks.some((check) => !check.passed)
						? `<form class="initiative-form" data-initiative-action="initiative.correct" data-id="${esc(current.id)}" data-revision="${proposal.revision}" data-attempt="${current.qa.history[0].number}">
					<label>Affected member <select name="member">${current.members.map((member) => `<option value="${esc(member.key)}">${esc(member.title)}</option>`).join("")}</select></label>
					<label>Target QA correction <textarea rows="3" name="correction" required></textarea></label>
					<div><button class="btn" type="submit">Request and start target correction</button></div>
				</form>`
						: ""
				}`
					: ""
			}
			<h2>Graph revisions</h2>
			${current.revisions
				.map(
					({
						revision,
						graph,
						approval,
					}) => `<details id="initiative-revision-${revision}" ${revision === proposal.revision ? "open" : ""}>
				<summary>Revision ${revision} · ${approval ? "Approved" : "Proposed"}</summary>
				${approval ? `<p>${esc(approval)}</p>` : ""}
				<ul>${graph.members
					.map(
						(
							member,
						) => `<li><b>${esc(member.key)}</b> · ${esc(member.intent)}<p>Acceptance criteria · ${esc(member.acceptance)}</p>
					${member.waitsFor.length ? `<ul>${member.waitsFor.map((edge) => `<li>${esc(edge.id)} · ${esc(edge.when)}</li>`).join("")}</ul>` : ""}
				</li>`,
					)
					.join("")}</ul></details>`,
				)
				.join("")}</section>`;
	}
	return `<section class="initiative-page">
		<h1>Initiatives</h1>
		${
			initiatives.length
				? `<ul>${initiatives
						.map(
							(
								item,
							) => `<li><a href="${link(item.id)}">${esc(item.revisions[0].graph.title)}</a>
			· ${item.revisions[0].approval ? "Approved" : "Awaiting approval"}</li>`,
						)
						.join("")}</ul>`
				: "<p>No initiatives yet.</p>"
		}
		<h2>Requests</h2>
		${
			requests.length
				? `<ul>${requests
						.map(
							(request) => `<li>
			<details id="request-${esc(request.id)}"><summary>${esc(messageTitle(request.text))}</summary>
				<p class="message-text">${attachedMessage(request.text, request.files)}</p>
				${attachedFiles(request.files)}
				<p>${esc(request.route?.kind ?? (request.triage?.terminal ? "Triage in progress" : "Awaiting triage"))}</p>
				${request.triage ? `<a href="${href(request.triage.objective)}">Open triage session</a>` : ""}
				${dispatch.tickets.find((ticket) => ticket.objective === request.triage?.objective)?.blocked ? `<p>${esc(dispatch.tickets.find((ticket) => ticket.objective === request.triage?.objective).blocked)}</p>` : ""}
				${
					!request.route && !request.triage?.terminal
						? `<form class="initiative-form" data-launch-triage="${esc(request.id)}">
					<label>Triage runtime <select name="runtime"><option value="codex" ${request.triage?.runtime !== "claude" ? "selected" : ""}>Codex</option><option value="claude" ${request.triage?.runtime === "claude" ? "selected" : ""}>Claude</option></select></label>
					<label><input name="authorizeWork" type="checkbox" ${request.triage?.authorizeWork ? "checked" : ""}> Also authorize one owner for a simple request</label>
					<button class="btn" type="submit">Start triage</button></form>`
						: ""
				}
				${request.route ? `<p>${esc(request.route.rationale)}</p><ul>${request.route.evidence.map((line) => `<li>${esc(line)}</li>`).join("")}</ul>` : ""}
				${triageOutcome(
					request,
					initiatives.find((item) => item.request === request.id),
				)}
			</details></li>`,
						)
						.join("")}</ul>`
				: "<p>No requests yet. Choose New request to get started.</p>"
		}</section>`;
}
function render() {
	const { screen, id, decision } = route();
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
	} else if (screen === "initiatives") {
		html = initiativeView(orchestration);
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
				screen === "objective" && lastContent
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
			const correction = view.querySelector(
				'[data-initiative-action="initiative.correct"]',
			);
			view.innerHTML = html;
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
	if (screen === "initiatives" && submittedRequest) {
		const details = document.getElementById(`request-${submittedRequest}`);
		if (details) {
			submittedRequest = null;
			details.open = true;
			details.scrollIntoView({ block: "nearest" });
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
	const { screen, id, review: pinnedReview } = route();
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
				screen === "initiatives"
					? Promise.all([
							api("initiative.list"),
							api("request.list"),
							id ? api("initiative.get", { id }) : null,
							api("dispatch.status"),
						]).then(([initiatives, requests, current, dispatch]) => ({
							initiatives,
							requests,
							current,
							dispatch,
						}))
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
					? "Queue an objective to launch separately."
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
				submittedRequest = id;
				location.hash = "#initiatives";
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
			`${authorization}${direct ? "" : '<p class="fine">Applies to single objectives. Initiatives still need plan approval.</p>'}${options}`,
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
			description: `${entry ? `${entry.text}\n\n` : ""}A private fork uses the worker’s conversation. Questions leave the main session and pending decisions unchanged. Closing clears this chat.`,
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
					? "All prerequisites must be satisfied before launch."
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
	else if (action.startsWith("inbox-")) {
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
