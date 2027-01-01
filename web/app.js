import {
	attachedMessage,
	attachmentPicker,
	chatAttachments,
} from "./attachments.js";
import { blockingDecisions, inboxAction, inboxView } from "./inbox.js";
import { installKeyboard } from "./keyboard.js";
import {
	bindObjectiveIntent,
	conditions,
	downloadPatch,
	objectiveView,
} from "./objective.js";
import { objectiveTree, requestHref } from "./objective-tree.js";
import { projectRulesAction, projectRulesView } from "./project-rules.js";
import {
	bindProposal,
	originalRequest,
	planView,
	readProposal,
} from "./proposal.js";
import {
	loadSoundPreference,
	observeEscalations,
	resetEscalations,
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
	skeleton,
	statusIcon,
	statusSymbols,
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
	inbox: "Inbox",
	settings: "Settings",
	requests: "Objectives",
	all: "Objectives",
};
const names = { codex: "Codex", claude: "Claude" };
let overview = { project: "", objectives: [], items: [] };
let objective = null;
let projectRules = null;
let orchestration = null;
let roots = [];
const openParents = new Set();
const foldedMatches = new Set();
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
let queueHash = "#all";
let disposePanel;
let returnTo;
let lastNav = "";
let requestVersion = 0;
let reading = false;
let submitForm;
let busy = false;
let sidebarAfterSubmit = false;
let toastTimer;
let interactions;
const modal = $("dialog");
loadSoundPreference();

function savedView(path) {
	try {
		return JSON.parse(sessionStorage.getItem(`kiros:view:${path}`));
	} catch {
		return null;
	}
}

export function projectLink(path) {
	const hash = savedView(path)?.hash;
	return path + (hash?.startsWith("#") ? hash : "#all");
}

const loadingDelay = 180;
function projectSession() {
	const requests = new AbortController();
	return {
		path: location.pathname,
		decisions: null,
		hash: location.hash,
		requests,
		api: request.bind(null, requests.signal),
	};
}
let project = projectSession();
let pendingDocument;
let stopLoading;
const dockWindow = crypto.randomUUID();
let lastBadge;

function claimDock() {
	if (document.hidden || !document.hasFocus()) return;
	try {
		localStorage.setItem("kiros:badge-owner", dockWindow);
	} catch {}
	lastBadge = undefined;
	syncDock();
}

function ownsDock() {
	try {
		return localStorage.getItem("kiros:badge-owner") === dockWindow;
	} catch {
		return document.hasFocus();
	}
}

async function syncDock() {
	if (!ownsDock()) return;
	const count = pendingDocument ? 0 : (project.decisions ?? 0);
	if (
		!pendingDocument &&
		project.decisions !== null &&
		/^\/p\/[\w-]+\/(?:react|legacy\/)?$/.test(project.path)
	) {
		try {
			localStorage.setItem("kiros:last-project", project.path);
		} catch {}
	}
	if (count === lastBadge) return;
	lastBadge = count;
	try {
		if (count) await navigator.setAppBadge?.(count);
		else await navigator.clearAppBadge?.();
	} catch {
		lastBadge = undefined;
	}
}
window.addEventListener("focus", claimDock);
window.addEventListener("pageshow", claimDock);
claimDock();

function beginLoading() {
	if (stopLoading) return;
	const host = document.createElement("div");
	host.id = "switch-loading";
	document.body.append(host);
	const timer = setTimeout(() => {
		const { screen } = route();
		if (interactions && isQueue(screen)) interactions.loading(host);
		else if (screen === "objective" || screen === "requests")
			host.innerHTML = skeleton("objective");
		else
			host.innerHTML = skeleton(
				isQueue(screen) ? "objectives" : pages[screen],
				3,
			);
	}, loadingDelay);
	stopLoading = () => {
		clearTimeout(timer);
		host.remove();
		stopLoading = null;
	};
}
function setPendingDocument(controller) {
	pendingDocument?.abort();
	pendingDocument = controller;
	const pending = Boolean(controller);
	document.body.classList.toggle("switching", pending);
	for (const element of document.querySelectorAll(
		".work, #rail > :not(.local)",
	))
		element.inert = pending;
}
function cancelNavigation() {
	if (!pendingDocument) return;
	setPendingDocument(null);
	syncDock();
	if (!reading || overview.project) stopLoading?.();
	interactions.projectChanged();
}
export async function switchProject(url, timeoutMs = 1800) {
	const target = new URL(url, location.href).pathname;
	if (target === project.path) {
		cancelNavigation();
		return;
	}
	modal.close();
	$(".objective-menu:popover-open")?.hidePopover();
	$("#switch-feedback")?.remove();
	setPendingDocument(new AbortController());
	syncDock();
	const { signal } = pendingDocument;
	if ($("#menu").checkVisibility()) toggleMenu(true);
	interactions.projectChanged(target);
	beginLoading();
	const timeout = setTimeout(recover, timeoutMs);
	signal.addEventListener("abort", () => clearTimeout(timeout), { once: true });
	function recover() {
		if (signal.aborted) return;
		cancelNavigation();
		toggleMenu(false);
		const error = document.createElement("div");
		error.id = "switch-feedback";
		error.setAttribute("role", "alert");
		$("#view").before(error);
		interactions.switchError(error, () => switchProject(url, 10000));
		error.querySelector("button").focus({ preventScroll: true });
	}
	window.addEventListener(
		"keydown",
		(event) => event.stopImmediatePropagation(),
		{ capture: true, signal },
	);
	window.addEventListener("pagehide", cancelNavigation, { signal });
	window.addEventListener("popstate", cancelNavigation, {
		signal,
		capture: true,
	});
	try {
		const response = await fetch(url, { signal, redirect: "error" });
		if (!response.ok || !(await response.text()).includes('src="./react.js"'))
			return recover();
		if (signal.aborted) return;
		history.pushState(null, "", url);
	} catch {
		return recover();
	}
	setPendingDocument(null);
	enterProject();
}
function saveView() {
	if (!overview.project) return;
	try {
		sessionStorage.setItem(
			`kiros:view:${project.path}`,
			JSON.stringify(snapshot()),
		);
	} catch {}
}
function currentView() {
	const saved = savedView(project.path);
	return saved?.hash === (project.hash || "#all") ? saved : null;
}
let updateView = history.state?.kirosUpdate;
if (updateView) history.replaceState(null, "");
if ($("#rail [data-react]")) {
	updateView ??= currentView();
	window.addEventListener("pagehide", saveView);
	window.addEventListener("popstate", enterProject);
}
applyView(updateView);
function applyView(view) {
	queueHash = view?.queueHash ?? "#all";
	query = view?.query ?? "";
	agent = view?.agent ?? "";
	selectedStep = view?.selectedStep ?? "";
	stepFilter = view?.stepFilter ?? "";
	openParents.clear();
	foldedMatches.clear();
	collapsedGroups.clear();
	recent.clear();
	for (const path of view?.openParents ?? []) openParents.add(path);
	for (const path of view?.foldedMatches ?? []) foldedMatches.add(path);
	for (const key of view?.collapsed ?? []) collapsedGroups.add(key);
	for (const id of view?.recent ?? []) rememberObjective(id);
}

function snapshot() {
	const scroll = [
		"#view",
		"#rows",
		"#panel-content",
		"#objective-body",
		".detailHead",
		"#nav",
	].map((selector) => [selector, $(selector)?.scrollTop]);
	return {
		hash: project.hash || "#all",
		queueHash,
		query,
		agent,
		selectedStep,
		stepFilter,
		collapsed: [...collapsedGroups],
		openParents: [...openParents],
		foldedMatches: [...foldedMatches],
		recent: [...recent.keys()],
		scroll,
		expanded: Array.from(
			document.querySelectorAll(
				"#view details[open][id], #nav details[open][id]",
			),
			(el) => el.id,
		),
	};
}
function reloadForUpdate() {
	history.replaceState({ kirosUpdate: { ...snapshot(), updated: true } }, "");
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
	if (updateView.updated) tell("Kiros updated.");
	updateView = null;
}

async function request(signal, method, params = {}) {
	signal.throwIfAborted();
	const response = await fetch("api", {
		signal,
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ method, params }),
	});
	signal.throwIfAborted();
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
	signal.throwIfAborted();
	if (!response.ok) throw Error(result.error || "The factory is unavailable.");
	return result;
}
function route(fragment = location.hash) {
	const [hash, search] = fragment.slice(1).split("?", 2);
	const params = new URLSearchParams(search);
	if (hash.startsWith("initiative/"))
		return { screen: "requests", planId: decodeURIComponent(hash.slice(11)) };
	if (hash.startsWith("request/"))
		return { screen: "requests", requestId: decodeURIComponent(hash.slice(8)) };
	if (["requests", "initiatives", "all"].includes(hash))
		return { screen: "all", pendingPlans: params.get("filter") === "plans" };
	if (hash.startsWith("objective/"))
		return {
			screen: "objective",
			id: decodeURIComponent(hash.slice(10)),
			review: Number(params.get("review")),
		};
	if (hash === "inbox")
		return { screen: "inbox", decision: params.get("decision") };
	return {
		screen:
			Object.hasOwn(groups, hash) || Object.hasOwn(pages, hash) ? hash : "all",
	};
}
function question(job) {
	return overview.items.find(
		(entry) => entry.objective === job.id && entry.kind === "decision",
	);
}
function group(job) {
	if (job.category) return job.category;
	const category = objectiveGroup(job, question(job));
	if (category === "review" && job.phase === "needs_attention") return "failed";
	if (category !== "done" || !job.pullRequest) return category;
	if (job.pullRequest.stale) return "pr-attention";
	if (job.pullRequest.state === "merged") return "merged";
	return job.pullRequest.state === "open" ? "pr-open" : "pr-attention";
}
function signal(job) {
	if (job.signal) return job.signal;
	if (job.status === "done")
		return ["Review accepted", pullRequestLabel(job.pullRequest)]
			.filter(Boolean)
			.join(" · ");
	if (job.status === "stopped") return "Objective stopped";
	const decision = question(job);
	if (decision) return decision.text;
	if (job.phase === "waiting")
		return job.waiting
			? `Waiting for ${job.waiting}`
			: job.blockedBy.join(" · ") || "Waiting for prerequisites";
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
	return job.steps?.find((s) => s.state === "ready")?.title || "Planning";
}
function navLink(key, label, glyph, count) {
	const { screen } = route();
	const active =
		screen === key || (key === "all" && Object.hasOwn(groups, screen));
	return `<a class="nav ${active ? "active" : ""}" ${count === 0 ? 'data-empty="true"' : ""} ${active ? 'aria-current="page"' : ""} href="#${key}">
   ${glyph}<span>${label}</span>${count === undefined ? "" : `<small>${count}</small>`}</a>`;
}
function updateNav() {
	const recentLinks = [...recent.keys()]
		.reverse()
		.map((path) => roots.find((root) => root.path === path))
		.filter(Boolean)
		.map((job) => {
			const active =
				job.path === location.hash.split("?")[0] ||
				job.children?.some((child) => child.id && child.id === objective?.id) ||
				(objective && objective.id === job.id) ||
				(job.plan?.id && job.plan.id === route().planId);
			return `<a class="nav${active ? " active" : ""}" ${active ? 'aria-current="page"' : ""} href="${esc(job.path)}" title="${esc(job.title)}">${icon("clock-counter-clockwise")}<span>${esc(job.title)}</span></a>`;
		});
	const html = `
   ${navLink("all", pages.all, icon("list"), roots.length)}
   ${navLink("inbox", pages.inbox, icon("tray"), blockingDecisions(overview.items).length)}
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
function runningActivity(job) {
	return job.steps
		?.filter((step) => step.state === "running")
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
	if (!job.steps?.length) return "";
	const bars = job.steps.map((s) => `<i class="${esc(s.state)}"></i>`).join("");
	return `<span class="bars" aria-hidden="true">${bars}</span><span>${job.progress.done}/${job.progress.total}</span>`;
}
const views = [
	"all",
	"decision",
	"running",
	"review",
	"waiting",
	"queued",
	"done",
	"stopped",
];
function matchesView(job, key) {
	if (key === "all") return true;
	if (key === "decision" && group(job) === "failed") return true;
	if (key === "done") return job.status === "done" || group(job) === "done";
	if (key === "running") return isInProgress(job);
	if (key === "failed")
		return group(job) === "failed" || job.phase === "needs_attention";
	return group(job) === key;
}
function agentFilter() {
	const runtimes = [
		...new Set(overview.objectives.map((j) => j.ownerRuntime).filter(Boolean)),
	].sort();
	if (agent && !runtimes.includes(agent)) runtimes.push(agent);
	return selectControl({
		name: "owner",
		label: "Filter by agent",
		value: agent,
		options: [
			{ value: "", label: "All agents" },
			...runtimes.map((value) => ({ value, label: names[value] || value })),
		],
	});
}

function toolbar(screen) {
	const ownerSelect = agentFilter();
	const tabs = views.map(
		(key) =>
			`<a href="#${key}" ${screen === key ? 'aria-current="page"' : ""}>${key === "all" ? "All" : groups[key]}<span id="count-${key}"></span></a>`,
	);
	return `<div class="head"><h1>Objectives</h1>
 <button class="btn primary mobile-new" type="button" data-action="new">${icon("plus")}New objective</button>
 <div class="toolbar"><label class="lookup">${icon("magnifying-glass")}
 <input type="search" id="query" aria-label="Filter objectives" placeholder="Search objectives" value="${esc(query)}"></label>
 ${ownerSelect}</div></div>
 <nav id="status-views" aria-label="Objective status">${tabs.join("")}</nav>
 <div class="columns"><span>Objective</span><span>Current activity</span><span>Agent</span><span>Progress</span></div><div id="rows"></div>`;
}

function queueSignal(job, screen) {
	if (screen === "running" && !job.children)
		return runningActivity(job) || signal(job);
	return signal(job);
}
function queueRow(job, screen) {
	const state =
		!job.children && (screen === "running" || screen === "failed")
			? screen
			: group(job);
	return {
		path: job.path,
		objective: job.id ? job : undefined,
		title: job.title,
		state,
		symbol: statusSymbols[state],
		signal: queueSignal(job, screen),
		agent: names[job.ownerRuntime] || job.ownerRuntime,
		active: Boolean(job.ownerRuntime && isInProgress(job)),
		progress: job.progress,
		steps: job.steps?.map((step, position) => ({ ...step, position })),
		branch: job.children && {
			id: `children-${encodeURIComponent(job.request.id)}`,
			count: job.plan.assignments.length || job.plan.proposed.length,
			expanded:
				openParents.has(job.path) ||
				(Boolean(screen !== "all" || query.trim() || agent) &&
					!foldedMatches.has(job.path)),
			rows: job.children.map((part) =>
				queueRow(
					part,
					screen === "running" && isInProgress(part) ? "running" : "all",
				),
			),
		},
	};
}

function legacyRow(job, child = false) {
	const text = esc(job.signal);
	const runtime = job.agent ? icon("terminal") + esc(job.agent) : "";
	const content = `<span class="queueTitle">${statusIcon(job.state, "activity-icon")}<b>${esc(job.title)}</b></span>
 <span class="signal" title="${text}">${text}</span><span class="agent">${runtime}</span><span class="mini">${job.branch ? icon("git-branch") + job.branch.count : miniProgress(job)}</span>`;
	const css = `queueRow${child ? " child-row" : ""}`;
	if (!job.path) return `<div class="${css}">${content}</div>`;
	const link = `<a class="${css}" href="${esc(job.path)}">${content}</a>`;
	if (!job.branch?.rows.length) return link;
	const { expanded, id, rows } = job.branch;
	return `<div class="objective-branch"><button type="button" class="branch-toggle" data-action="branch" data-id="${esc(job.path)}" aria-label="Sub-objectives of ${esc(job.title)}" aria-expanded="${expanded}" aria-controls="${id}">${icon("caret-right")}</button>${link}</div>
 <div role="group" aria-label="${esc(job.title)}" class="child-rows" id="${id}" ${expanded ? "" : "hidden"}>${rows.map((part) => legacyRow(part, true)).join("")}</div>`;
}

function searchable(job) {
	return [
		job.request?.text,
		job.request?.id,
		job.id,
		job.title,
		signal(job),
		job.intent,
		job.steps?.map((step) => step.title).join(" "),
		job.plan?.id,
	]
		.filter(Boolean)
		.join(" ");
}

function updateRows() {
	const { screen, pendingPlans } = queuePage();
	const needle = query.trim().toLocaleLowerCase();
	const byStatus = new Map(views.map((key) => [key, 0]));
	const visible = [];
	for (const job of roots) {
		const rootMatch =
			!needle || searchable(job).toLocaleLowerCase().includes(needle);
		const matches = (part) =>
			(!agent || agent === part.ownerRuntime) &&
			(rootMatch || searchable(part).toLocaleLowerCase().includes(needle));
		const children = job.children?.filter(matches);
		const includeRoot = matches(job);
		if (!includeRoot && !children?.length) continue;
		function inView(key) {
			if (key === "all") return true;
			if (includeRoot && matchesView(job, key)) return true;
			return key !== "done" && children?.some((part) => matchesView(part, key));
		}
		for (const [key, n] of byStatus) if (inView(key)) byStatus.set(key, n + 1);
		if (!inView(screen) || (pendingPlans && !job.plan?.pending)) continue;
		const parts = children?.filter(
			(part) => screen === "all" || matchesView(part, screen),
		);
		visible.push(parts?.length ? { ...job, children: parts } : job);
	}
	const sections = [];
	for (const [key, label] of Object.entries(groups)) {
		const jobs = visible
			.filter((j) => (screen === "all" ? group(j) === key : key === screen))
			.sort((a, b) => newestFirst(a, b, key));
		if (!jobs.length) continue;
		sections.push({
			key,
			label: key === "decision" ? "Decisions and approvals" : label,
			symbol: statusSymbols[key],
			mode:
				screen === "all"
					? "group"
					: views.includes(screen)
						? "rows"
						: "heading",
			open: !collapsedGroups.has(key),
			rows: jobs.map((job) => queueRow(job, screen)),
		});
	}
	if (interactions) {
		interactions.rows(
			$("#objective-queue"),
			sections,
			{
				query,
				agentFilter: agentFilter(),
				scope: JSON.stringify([
					location.pathname,
					screen,
					query,
					agent,
					pendingPlans,
				]),
				onAction: queueAction,
				tell,
				tabs: views.map((key) => ({
					key,
					label: key === "all" ? "All" : groups[key],
					current: key === screen,
					count: byStatus.get(key),
				})),
			},
			Boolean(roots.length),
			clearFilters,
		);
		return;
	}
	for (const [key, n] of byStatus) {
		const count = document.getElementById(`count-${key}`);
		count.textContent = n;
		count.parentElement.hidden = key === "stopped" && !n && screen !== key;
	}

	const html =
		sections
			.map(({ key, label, mode, open, rows }) => {
				const heading = `${statusIcon(key)}${label}<small>${rows.length}</small>`;
				const content = rows.map((job) => legacyRow(job)).join("");
				if (mode === "rows") return content;
				if (mode === "heading")
					return `<div class="group ${key}">${heading}</div>${content}`;
				return `<details data-objective-group="${key}"${open ? " open" : ""}>
			<summary class="group ${key}" id="group-${key}">${heading}${icon("caret-down", "group-toggle")}</summary>${content}
		</details>`;
			})
			.join("") ||
		`<p class="empty">${roots.length ? "No objectives match this view." : "Choose New objective to get started."}</p>`;
	if (html !== lastRows || !$("#rows").childElementCount) {
		$("#rows").innerHTML = html;
		lastRows = html;
	}
}

function clearFilters() {
	query = "";
	agent = "";
	lastContent = "";
	if (location.hash !== "#all") {
		window.addEventListener("hashchange", () => $("#query")?.focus(), {
			once: true,
		});
		location.hash = "#all";
	} else {
		render();
		$("#query").focus();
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
function triageOutcome(request) {
	const { route, triage } = request;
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
				detail("Regression check", route.regressionCheck)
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
			if (!pending && triage) return detail("Answered", route.question);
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
			return detail("Acceptance criteria", route.acceptance);
		case "initiative":
			return detail("Suggested plan", route.proposal);
		default:
			return "";
	}
}

function requestDetail(request, summary, dispatch) {
	const { triage, route } = request;
	const blocked = dispatch.tickets.find(
		(ticket) => ticket.objective === triage?.objective,
	)?.blocked;
	return `<section class="initiative-page request-page">
		<a class="back" href="#all">${icon("arrow-left")}Objectives</a>
		<header class="request-header">
			<h1>${esc(summary.title)}</h1>
			<p>${esc(summary.signal)}</p>
		</header>
		<section class="request-result" aria-labelledby="request-result">
			<h2 id="request-result">Outcome</h2>
			${triageOutcome(request)}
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
		${originalRequest(request)}
 </section>`;
}

function requestView() {
	if (!orchestration) return skeleton("objective");
	const { request, current, dispatch } = orchestration;
	const summary = orchestration.root;
	if (!summary || !request)
		return '<p class="empty">This objective is unavailable. <a href="#all">Back to Objectives</a></p>';
	return current
		? planView(current, request, summary)
		: requestDetail(request, summary, dispatch);
}

function isQueue(screen) {
	return screen === "all" || Object.hasOwn(groups, screen);
}

function queuePage() {
	return interactions ? route(queueHash) : route();
}

function closePanel() {
	location.hash = queueHash;
}

function renderWorkspace(view, screen) {
	const detail = screen === "objective" || screen === "requests";
	if (!detail && !isQueue(screen)) {
		disposePanel?.(false);
		disposePanel = undefined;
		return view;
	}
	if (!detail) queueHash = location.hash || "#all";
	let queue = $("#objective-queue");
	if (!queue) {
		queue = document.createElement("div");
		queue.id = "objective-queue";
		view.replaceChildren(queue);
	}
	updateRows();
	const exiting = $("#objective-panel")?.inert;
	if (!detail) {
		if (!exiting) disposePanel?.();
		return null;
	}
	if (exiting) disposePanel(false);
	if (!disposePanel) {
		const panel = document.createElement("aside");
		panel.id = "objective-panel";
		panel.setAttribute("aria-label", "Objective details");
		panel.innerHTML =
			'<div id="panel-controls"></div><div id="panel-content"></div>';
		view.append(panel);
		disposePanel = interactions.panel(panel, project.path, closePanel, () => {
			disposePanel = undefined;
			if (
				isQueue(route().screen) &&
				!modal.open &&
				queue.isConnected &&
				(document.activeElement === document.body ||
					panel.contains(document.activeElement))
			) {
				const row =
					returnTo &&
					queue.querySelector(`a.queueRow[href="${CSS.escape(returnTo)}"]`);
				(row?.checkVisibility() ? row : $("#query")).focus({
					preventScroll: true,
				});
			}
			returnTo = undefined;
		});
		if (!queue.checkVisibility() && queue.contains(document.activeElement))
			$("#panel-close").focus();
	}
	return $("#panel-content");
}

function render() {
	const page = route();
	const { screen, decision } = page;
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
	const label =
		objective?.title ||
		orchestration?.current?.revisions[0].graph.title ||
		pages[screen] ||
		groups[screen] ||
		"Objectives";
	$("#path").textContent = `${overview.project || "Factory"} / ${label}`;
	document.title = `${label} · Kiros`;
	const content = interactions ? renderWorkspace(view, screen) : view;
	let html;
	if (!content) {
		lastContent = "queue";
	} else if (screen === "objective" || (screen === "requests" && objective)) {
		const parent = orchestration?.root?.children ? orchestration.root : null;
		html = objective
			? objectiveView(objective, {
					objectives: overview.objectives,
					workerList,
					filter: stepFilter,
					step: selectedStep,
					review,
					parent,
					request: orchestration?.request,
					activity: orchestration?.activity,
				})
			: skeleton("objective");
	} else if (screen === "requests") {
		html = requestView();
	} else if (screen === "inbox") {
		html = inboxView(overview.items, overview.objectives);
	} else if (screen === "settings") {
		html = settingsView() + projectRulesView(projectRules);
	} else {
		html = toolbar(screen);
	}
	if (content && html !== lastContent) {
		// Keep an active queue filter editable when only the data changes.
		if (
			interactions ||
			!lastContent ||
			screen === "objective" ||
			(screen !== "all" && Object.hasOwn(pages, screen)) ||
			!$("#query") ||
			(document.activeElement !== $("#query") &&
				!document.querySelector('.toolbar [aria-expanded="true"]'))
		) {
			const viewScroll =
				(screen === "objective" || screen === "requests") && lastContent
					? [`#${content.id}`, ".detailHead", "#objective-body"].map(
							(selector) => [selector, $(selector)?.scrollTop],
						)
					: [];
			const folded =
				lastContent && content.querySelector("#sub-objectives:not([open])");
			const expanded = new Set(
				lastContent
					? Array.from(content.querySelectorAll("details[open]"), (el) => el.id)
					: [],
			);
			const draft = content.querySelector("#initiative-edit[open] form");
			const authorization = content.querySelector(
				'[data-initiative-action="initiative.begin"]',
			);
			const correction = content.querySelector(
				'[data-initiative-action="initiative.correct"]',
			);
			content.innerHTML = html;
			const nextAuthorization = content.querySelector(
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
			const nextCorrection = content.querySelector(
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
			const editor = content.querySelector("#initiative-edit form");
			if (
				editor &&
				draft &&
				editor.dataset.id === draft.dataset.id &&
				editor.dataset.revision === draft.dataset.revision
			) {
				editor.replaceWith(draft);
			} else bindProposal(editor);
			for (const details of content.querySelectorAll("details"))
				if (expanded.has(details.id)) details.open = true;
			if (folded)
				content.querySelector("#sub-objectives")?.removeAttribute("open");
			bindObjectiveIntent(content);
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
		if (!interactions) updateRows();
		if (rows !== rowsBefore)
			$("#status-views [aria-current]")?.scrollIntoView({
				block: "nearest",
				inline: "nearest",
			});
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
async function refresh(overviewOnly = false) {
	const version = ++requestVersion;
	const page = route();
	const { screen, planId, review: pinnedReview } = page;
	reading = true;
	try {
		if (!overviewOnly) interactions?.projects(refreshCommands);
		const factory = await project.api("web.overview");
		if (version !== requestVersion) return;
		project.decisions = blockingDecisions(factory.items).length;
		syncDock();
		observeEscalations(factory.items);
		if (overviewOnly) return;
		const plan =
			screen === "requests" &&
			factory.plans.find((item) =>
				planId ? item.id === planId : item.request === page.requestId,
			);
		const source =
			(screen === "objective" || screen === "requests") &&
			factory.requests.find((item) =>
				screen === "requests"
					? item.id === (plan?.request ?? page.requestId)
					: item.objective === page.id,
			);
		const id =
			page.id ??
			(source?.objective &&
			factory.objectives.some((item) => item.id === source.objective)
				? source.objective
				: null);
		const [detail, sessions, rules, request, current, dispatch] =
			await Promise.all([
				id ? project.api("objective.get", { id }) : null,
				id ? project.api("web.workers", { id }) : null,
				screen === "settings"
					? project
							.api("web.projectRules")
							.catch((error) => ({ error: error.message }))
					: null,
				source ? project.api("request.get", { id: source.id }) : null,
				plan ? project.api("initiative.get", { id: plan.id }) : null,
				source && !id && !plan ? project.api("dispatch.status") : null,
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
			saved = await project.api("result.get", { id, number });
			if (version === requestVersion) reviewReadAt = Date.now();
		}
		if (version !== requestVersion) return;
		overview = factory;
		projectRules = rules;
		roots = objectiveTree(factory, group);

		const root = roots.find(
			(item) =>
				(source && item.request?.id === source.id) ||
				(id &&
					(item.id === id || item.children?.some((child) => child.id === id))),
		);
		const item = root?.children?.find((child) => child.id === id) ?? root;
		const activity =
			item?.phase === "waiting" && item.waiting
				? `Waiting for ${item.waiting}`
				: item?.phase === "executing"
					? runningActivity(item)
					: "";
		orchestration = { request, current, dispatch, root, activity };
		if (
			root &&
			(!lastContent || objective?.id !== id || !recent.has(root.path))
		)
			rememberObjective(root.path);
		objective = detail;
		workerList = sessions;
		review = saved;
		const retried = $("#network").contains(document.activeElement);
		$("#network").hidden = true;
		render();
		restoreUpdatedView();
		if (retried) $("#view").focus({ preventScroll: true });
	} catch (error) {
		if (overviewOnly || version !== requestVersion) return;
		if (screen === "objective" && error.message === "Unknown objective.") {
			recent.delete(href(page.id));
			location.hash = "#all";
			tell("This objective is no longer available.");
			return;
		}
		const message = `Couldn’t refresh · ${error.message}`;
		if (interactions) interactions.error(message, () => refresh());
		else $("#network").textContent = message;
		$("#network").hidden = false;
		if (screen === "settings" && !projectRules) {
			projectRules = { error: error.message };
			render();
		}
		if (
			(screen === "objective" || screen === "requests") &&
			!objective &&
			!orchestration
		)
			($("#panel-content") ?? $("#view")).innerHTML =
				'<p class="empty">This objective is unavailable. <a href="#all">Back to queue</a></p>';
	} finally {
		if (version === requestVersion) {
			reading = false;
			if (!overviewOnly && !pendingDocument) stopLoading?.();
		}
	}
}
export function tell(text) {
	clearTimeout(toastTimer);
	function show(message) {
		if (interactions) interactions.toast(message);
		else $("#message").textContent = message;
	}
	show(text);
	toastTimer = setTimeout(() => show(""), 7500);
}
function openDialog(title, mode, description = "", destructive = false) {
	modal.dataset.mode = mode;
	modal.setAttribute("role", mode === "confirm" ? "alertdialog" : "dialog");
	$("#modalTitle").textContent = title;
	if (interactions && destructive)
		interactions.confirm($("#description"), description);
	else $("#description").textContent = description;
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
	if (pendingDocument) return;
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
		config.destructive,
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
	const { launch, triage } = await project.api("request.launch", {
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
				title: "New objective",
				description: direct
					? "Add an objective to the queue. You can start it later."
					: "Describe the outcome you want. Kiros works out the steps.",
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
				submit: direct ? "Add to queue" : "Create objective",
			},
			async ({ parent, condition, runtime, fileIds }, data) => {
				const text = String(data.get("text") ?? "");
				if (direct) {
					const row = await project.api("objective.add", {
						id,
						intent: text,
						fileIds,
						waitsFor: parent ? [{ id: parent, when: condition }] : [],
					});
					location.hash = href(row.id);
					return "Objective queued.";
				}
				await project.api("request.submit", { id, text, fileIds });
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
			`${authorization}${direct ? "" : '<p class="fine">If Kiros splits the work, you approve the plan first.</p>'}${options}`,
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
	const { owner } = await project.api("objective.get", { id });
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
			const { answer } = await project.api("web.clarify", {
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
function queueAction(action, jobs) {
	const session = project;
	const single = jobs.length === 1;
	const uniqueTitles =
		new Set(jobs.map((job) => job.title)).size === jobs.length;
	const targets = jobs
		.map((job) => {
			const label = uniqueTitles
				? `“${job.title}”`
				: `“${job.title}” [${job.id}]`;
			return action === "complete"
				? `${label} (review ${job.reviewOrder})`
				: label;
		})
		.join(", ");
	const runtimes = jobs[0].ownerRuntime
		? [jobs[0].ownerRuntime]
		: ["codex", "claude"];
	const config = {
		stop: {
			title: single ? "Stop objective?" : `Stop ${jobs.length} objectives?`,
			description:
				"Kiros ends the owner session and keeps the history and reviews. Independent agents may still be running.",
			destructive: true,
			submit: single ? "Stop objective" : "Stop objectives",
			receipt: "Objective stopped.",
		},
		delete: {
			title: single ? "Delete objective?" : `Delete ${jobs.length} objectives?`,
			description:
				"Kiros removes the history and ends any remaining owner session. The checkout stays on disk. This cannot be undone.",
			destructive: true,
			submit: single ? "Delete objective" : "Delete objectives",
			receipt: "Objective deleted.",
		},
		complete: {
			title: single
				? "Mark objective as done?"
				: `Mark ${jobs.length} objectives as done?`,
			description:
				"Accept the listed reviews. Publishing and merging are separate actions.",
			submit: "Mark as done",
			receipt: "Objective marked as done.",
		},
		requeue: {
			title: single
				? "Requeue objective?"
				: `Requeue ${jobs.length} objectives?`,
			description:
				"Only requeue work stopped by mistake or left behind by an agent. Kiros checks that no agent is working and saves your reason. Launch an agent separately.",
			fields: [
				{ name: "reason", label: "Reason", type: "textarea", required: true },
			],
			submit: "Requeue",
			receipt: "Objective queued. No agent launched.",
		},
		run: {
			title: single ? "Launch agent" : `Launch ${jobs.length} agents`,
			description:
				"Kiros prepares each checkout and opens or reconnects its Herdr session.",
			fields: [
				{
					name: "runtime",
					label: "Agent",
					type: "select",
					options: runtimes.map((r) => ({ value: r, label: names[r] })),
				},
			],
			submit: "Launch",
			receipt: "Session open.",
		},
	}[action];
	form(
		{ fields: [], ...config, description: `${targets}. ${config.description}` },
		async ({ reason, runtime }) => {
			let done = 0;
			for (const job of jobs) {
				const { id } = job;
				try {
					const params = { id };
					if (action === "requeue") {
						Object.assign(params, {
							previous: job.status,
							reason,
							confirm: true,
						});
					} else {
						const current = await session.api("objective.get", { id });
						if (current.status !== job.status)
							throw Error(
								"The status changed. Refresh the queue and try again.",
							);
						if (action === "complete") params.review = job.reviewOrder;
						if (action === "run") {
							if (!current.gate.open || current.owner?.address)
								throw Error(
									"This objective is blocked or already has an agent.",
								);
							params.runtime = runtime;
						}
					}
					const result = await session.api(`objective.${action}`, params);
					if (action === "run" && !result.address)
						throw Error("No session opened. Check the dispatch queue.");
					if (action === "delete") {
						recent.delete(href(id));
						if (objective?.id === id) location.hash = "#all";
					}
					done++;
				} catch (error) {
					if (!done) throw Error(`${job.title}: ${error.message}`);
					return `${done} of ${jobs.length} succeeded. Stopped at ${job.title}: ${error.message}`;
				}
			}
			return single ? config.receipt : `${done} objectives updated.`;
		},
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
				await project.api("web.waitForInput", { id, key, text });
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
				await project.api("objective.dependencies", { id, previous, waitsFor });
				return "Prerequisites updated.";
			},
		);
	} else if (["stop", "delete", "complete", "run"].includes(action)) {
		queueAction(action, [
			{
				...objective,
				reviewOrder: number,
				ownerRuntime: objective.owner?.runtime,
			},
		]);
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
				const updated = await project.api("objective.context", {
					id,
					text,
					fileIds,
				});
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
					const result = await project.api("objective.followUp", {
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
				const result = await project.api("objective.followUp", {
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
	}
}
let updateCommands;
function refreshCommands() {
	if (!modal.open || modal.dataset.mode !== "search") return;
	updateCommands();
	$(".command").refresh();
}
function search() {
	dialogAttachments?.dispose();
	dialogAttachments = null;
	submitForm = null;
	const hits = roots.map((job) => {
		const state = group(job);
		const label = state === "failed" ? "Verification failed" : groups[state];
		return `<a class="hit" role="option" aria-selected="false" href="${esc(job.path)}" data-filter="${esc([job, ...(job.children ?? [])].map(searchable).join(" "))}">${statusIcon(state)}<span>${esc(job.title)}<small>${label}</small></span><span class="return-key" aria-hidden="true">↵</span></a>`;
	});
	$("#fields").hidden = false;
	$("#fields").innerHTML =
		`<div class="command"><header class="command-search">${icon("magnifying-glass")}
		<input id="lookup" type="text" role="combobox" autocomplete="off" aria-label="Search objectives" aria-controls="search-results" aria-expanded="true" placeholder="Search by title, ID, or command">
		<button class="command-close" type="button" aria-label="Close search"><kbd>Esc</kbd></button></header>
		<div id="search-results" class="searchHits" role="listbox" aria-label="Commands and objectives">${interactions ? "<div data-commands></div>" : `<button class="hit" role="option" aria-selected="false" type="button" data-action="new" data-filter="New objective" data-keep-command-open>${icon("plus")}<span>New objective</span><span class="return-key" aria-hidden="true">↵</span></button>`}${hits.join("")}</div>
		<p class="search-empty" role="status">No matching objectives.</p><div class="command-hints"><span><kbd>↑ ↓</kbd> Navigate</span><span><kbd>↵</kbd> Open</span></div></div>`;
	updateCommands = interactions?.commands($("[data-commands]"));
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
	const { signal } = project.requests;
	busy = true;
	$("#ok").setAttribute("aria-busy", "true");
	$("#ok").disabled = true;
	$("#cancel").disabled = true;
	$("#formError").hidden = true;
	try {
		dialogAttachments?.lock(true);
		const ids = await dialogAttachments?.upload();
		if (signal.aborted) return;
		const data = new FormData($("#form"));
		const values = Object.fromEntries(
			Array.from(data, ([key, value]) => [key, String(value).trim()]),
		);
		if (ids?.length) values.fileIds = ids;
		const receipt = await submitForm(values, data);
		if (signal.aborted) return;
		if (receipt === false) return;
		modal.close();
		tell(receipt || "Saved.");
		await refresh();
	} catch (error) {
		if (signal.aborted) return;
		$("#formError").textContent = error.message;
		$("#formError").hidden = false;
		if (sidebarAfterSubmit) tell(error.message);
	} finally {
		if (!signal.aborted) {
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
	if (!form.isConnected) return;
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
	const result = await project.api(method, params);
	if (result.launch?.blocked) tell(result.launch.blocked);
	else if (method === "initiative.qa")
		tell(
			result.closed
				? "Verified on target."
				: "The objective still needs verification.",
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
	const { signal } = project.requests;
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
		if (!signal.aborted) tell(error.message);
	} finally {
		if (!signal.aborted) {
			submitter.disabled = false;
			busy = false;
			await refresh();
			if (!signal.aborted)
				document.getElementById(`request-${id}`)?.setAttribute("open", "");
		}
	}
});

document.addEventListener("input", (e) => {
	if (e.target.id === "query") {
		foldedMatches.clear();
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
		foldedMatches.clear();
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
		if (interactions) {
			event.preventDefault();
			updateRows();
		}
	}
	const button = event.target.closest("[data-action]");
	if (!button) return;
	const { action, id } = button.dataset;
	const { api } = project;
	const { signal } = project.requests;
	const report = (error) => {
		if (!signal.aborted) tell(error.message);
	};
	if (action === "branch") {
		lastRows = "";
		const next = button.getAttribute("aria-expanded") !== "true";
		if (next) {
			openParents.add(id);
			foldedMatches.delete(id);
		} else {
			openParents.delete(id);
			foldedMatches.add(id);
		}
		if (interactions) return updateRows();
		button.setAttribute("aria-expanded", String(next));
		document.getElementById(button.getAttribute("aria-controls")).hidden =
			!next;
	} else if (action === "test-sound") {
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
		}).catch(report);
	} else if (action === "new") newRequest();
	else if (action === "queue") closePanel();
	else if (action === "show-plan-controls") {
		const controls = $("#plan-controls");
		controls.open = true;
		controls.querySelector("summary").focus();
	} else if (action.startsWith("inbox-")) {
		const entry =
			overview.items.find((i) => i.ref === id) ||
			objective?.inbox.find((i) => i.ref === id);
		if (entry && action === "inbox-clarify")
			askWorker(entry.objective, entry).catch(report);
		else if (entry) inboxAction(action, entry, { api, form });
	} else if (objective) {
		if (action === "ask-worker") askWorker(objective.id).catch(report);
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
			project.hash = location.hash;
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
function enterProject() {
	if (project.path === location.pathname) return;
	saveView();
	project.requests.abort();
	project = projectSession();
	updateView = currentView();
	applyView(updateView);
	resetEscalations();
	overview = { project: "", objectives: [], items: [] };
	roots = [];
	workerList = { sessions: [], available: true };
	focusedDecision = objective = review = orchestration = projectRules = null;
	lastNav = lastRows = lastContent = "";
	reviewReadAt = 0;
	clearTimeout(toastTimer);
	interactions.toast("");
	$("#network").hidden = true;
	$("#nav").replaceChildren();
	$("#projectName").textContent = "";
	$("#path").textContent = document.title = "Kiros";
	modal.close();
	dialogAttachments?.dispose();
	dialogAttachments = null;
	correctionAttachments
		.get($('[data-initiative-action="initiative.correct"]'))
		?.dispose();
	$("#fields").replaceChildren();
	$("#description").replaceChildren();
	$("#formError").replaceChildren();
	submitForm = null;
	sidebarAfterSubmit = busy = false;
	$("#ok").removeAttribute("aria-busy");
	$("#ok").disabled = $("#cancel").disabled = false;
	$(".objective-menu:popover-open")?.hidePopover();
	$("#switch-feedback")?.remove();
	toggleMenu(false);
	interactions.projectChanged();
	loadProject();
}
window.addEventListener("hashchange", (event) => {
	if (new URL(event.oldURL).pathname !== new URL(event.newURL).pathname) return;
	project.hash = location.hash;
	updateView = null;
	if (modal.open && modal.dataset.mode === "terminal") modal.close();
	stepFilter = "";
	selectedStep = "";
	focusedDecision = null;
	objective = null;
	review = null;
	orchestration = null;
	lastContent = "";
	const { screen } = route();
	const keepQueue =
		interactions &&
		$("#objective-queue") &&
		(isQueue(screen) || screen === "objective" || screen === "requests");
	if (disposePanel && isQueue(screen))
		returnTo = $("#rows a[aria-current]")?.getAttribute("href");
	if (!keepQueue && (!$("#rows") || !isQueue(screen))) {
		query = "";
		agent = "";
		queueHash = "#all";
	}
	if (!keepQueue || (isQueue(screen) && queueHash !== location.hash))
		foldedMatches.clear();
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
	else if (soundsEnabled || (navigator.setAppBadge && ownsDock()))
		refresh(true);
}, 6000);
export function start(components) {
	interactions = components;
	loadProject();
}
function loadProject() {
	syncDock();
	if (interactions) {
		disposePanel?.(false);
		disposePanel = undefined;
	}
	$("#view").replaceChildren();
	beginLoading();
	refresh();
}
if (!$("#rail [data-react]")) start();
