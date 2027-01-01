export function esc(value) {
	return String(value ?? "").replace(
		/[&<>"']/g,
		(char) =>
			({
				"&": "&amp;",
				"<": "&lt;",
				">": "&gt;",
				'"': "&quot;",
				"'": "&#39;",
			})[char],
	);
}
export function icon(name, cssClass = "") {
	return (
		'<svg aria-hidden="true" class="' +
		esc(cssClass) +
		'"><use href="/icons.svg#i-' +
		esc(name) +
		'"></use></svg>'
	);
}

export function objectiveHref(id, review) {
	const hash = `#objective/${encodeURIComponent(id)}`;
	return review ? `${hash}?review=${review}` : hash;
}

export const statusSymbols = {
	decision: "circle-half",
	blocked: "circle-half",
	running: "circle-notch",
	review: "file-text",
	done: "check-circle",
	merged: "git-branch",
	"pr-open": "git-branch",
	"pr-attention": "circle-half",
	stopped: "x",
	failed: "x",
	queued: "circle-dashed",
	ready: "circle-dashed",
	waiting: "clock-counter-clockwise",
};

function groupEventOrder(job, group) {
	switch (group) {
		case "merged": {
			const mergedAt = Date.parse(job.pullRequest?.mergedAt);
			return Number.isFinite(mergedAt) ? mergedAt : -Infinity;
		}
		case "done":
		case "pr-open":
		case "pr-attention":
			return job.completedOrder ?? -Infinity;
		case "failed":
		case "review":
			return job.reviewOrder ?? -Infinity;
		default:
			return -Infinity;
	}
}

export function newestFirst(a, b, group) {
	const aOrder = groupEventOrder(a, group);
	const bOrder = groupEventOrder(b, group);
	if (aOrder !== bOrder) return bOrder - aOrder;
	return (b.createdOrder ?? 0) - (a.createdOrder ?? 0);
}

export function objectiveGroup(job, pendingDecision) {
	if (job.status === "done" || job.status === "stopped") return job.status;
	if (pendingDecision) return "decision";
	if (job.phase === "waiting") return "waiting";
	if (job.phase === "queued") return "queued";
	if (job.phase === "ready" || job.phase === "needs_attention") return "review";
	return "running";
}

export function canAccept(objective, number) {
	return (
		objective.acceptance?.eligible === true &&
		objective.acceptance.number === number &&
		objective.results.at(-1)?.number === number
	);
}

export function reviewLabel(acceptance) {
	return (
		{
			required: "Independent review required",
			queued: "Independent review queued",
			running: "Independent review running",
			changes_requested: "Independent review · Changes requested",
			correcting: "Owner correcting review findings",
			failed: "Independent review failed",
			unconfirmed: "Reviewer launch unconfirmed",
			passed: "Independent review passed",
			not_required: "Independent review not required",
		}[acceptance?.review] ?? "Independent review status unavailable"
	);
}

export function pullRequestLabel(pr) {
	if (!pr) return "";
	if (pr.stale) return "PR status out of date";
	if (pr.state === "open")
		return (
			{
				draft: "Draft PR",
				ci: "CI pending or failing",
				review: "Waiting for review",
				conflicts: "Merge conflicts",
				behind: "Branch needs updating",
				blocked: "Merge blocked",
			}[pr.reason] ?? "PR open"
		);
	return (
		{
			merged: "PR merged",
			closed: "PR closed without merging",
			unpublished: "PR not published",
			unknown: "PR status unknown",
		}[pr.state] ?? ""
	);
}

export function statusIcon(state, extraClass = "") {
	const motion = state === "running" ? " spin" : "";
	return icon(
		statusSymbols[state],
		`tone-${state}${motion} ${extraClass}`.trim(),
	);
}

export function selectControl({
	name,
	label,
	options,
	value,
	required = false,
	placeholder = "",
}) {
	const id = `select-${esc(name)}`;
	const selected = options.find((option) => option.value === value);
	return `<div class="select" data-name="${esc(name)}" data-placeholder="${esc(placeholder)}">
		<button type="button" id="${id}" role="combobox" aria-label="${esc(label)}" aria-haspopup="listbox"
			aria-controls="${id}-list" aria-expanded="false"${required ? ' aria-required="true"' : ""}>
			<span>${esc(selected?.label ?? placeholder)}</span>${icon("caret-down")}
		</button>
		<div data-popover aria-hidden="true"><div id="${id}-list" role="listbox" aria-label="${esc(label)}">
			${options.map((option) => `<div role="option" data-value="${esc(option.value)}" data-label="${esc(option.label)}"${option === selected ? ' aria-selected="true"' : ""}><span>${esc(option.label)}</span>${icon("check")}</div>`).join("")}
		</div></div>
		<input type="hidden" name="${esc(name)}" value="${esc(value)}">
	</div>`;
}

// Dialogs can scroll on a phone. Keep their menus inside the viewport without resizing the dialog.
function placeDialogMenu(root) {
	const trigger = root.querySelector("button");
	if (trigger.getAttribute("aria-expanded") !== "true") return;
	const box = trigger.getBoundingClientRect();
	const menu = root.querySelector("[data-popover]");
	const list = menu.querySelector('[role="listbox"]');
	const gap = 4;
	const below = window.innerHeight - box.bottom - gap - 12;
	const above = box.top - gap - 12;
	const height = Math.min(208, list.scrollHeight);
	const opensUp = below < height + 12 && above > below;
	menu.style.setProperty("--menu-width", `${box.width}px`);
	menu.style.setProperty("--menu-left", `${box.left}px`);
	menu.style.setProperty(
		"--menu-height",
		`${Math.max(32, (opensUp ? above : below) - 12)}px`,
	);
	menu.style.setProperty(
		"--menu-top",
		`${opensUp ? box.top - menu.offsetHeight - gap : box.bottom + gap}px`,
	);
}
export function installDialogMenus() {
	document.addEventListener("basecoat:popover", ({ detail }) => {
		const root = detail?.source;
		if (root?.matches("dialog .select"))
			queueMicrotask(() => placeDialogMenu(root));
	});
	function repositionDialogMenu() {
		const trigger = document.querySelector(
			'dialog[open] .select > [aria-expanded="true"]',
		);
		if (trigger) placeDialogMenu(trigger.parentElement);
	}
	window.addEventListener("resize", repositionDialogMenu);
	document.addEventListener(
		"scroll",
		(event) => {
			if (event.target.matches?.("dialog")) repositionDialogMenu();
		},
		true,
	);
}
