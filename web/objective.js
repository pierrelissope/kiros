import { attachedFiles, attachedMessage } from "./attachments.js";
import { blockingDecisions, inboxItem } from "./inbox.js";
import {
	canAccept,
	esc,
	icon,
	objectiveGroup,
	objectiveHref,
	pullRequestLabel,
	reviewLabel,
	statusIcon,
} from "./ui.js";
import { workersPanel } from "./workers.js";

const stepStates = {
	done: ["Done", "check-circle"],
	running: ["Running", "circle-notch"],
	blocked: ["Blocked", "circle-half"],
	waiting: ["Waiting", "clock-counter-clockwise"],
	ready: ["Ready", "circle-dashed"],
	review: ["In review", "file-text"],
	failed: ["Failed", "x"],
	queued: ["Queued", "circle-dashed"],
};

const phases = {
	queued: "Queued",
	active: "Running",
	executing: "Running",
	framing: "Planning",
	routing: "Routing",
	waiting: "Waiting",
	ready: "Work submitted",
	done: "Review accepted",
	stopped: "Stopped",
	needs_attention: "Verification failed",
};

const kinds = {
	patch: "Patch",
	pr: "Pull request",
	report: "Report",
	artifact: "Artifact",
};
const labels = {
	context: "Context",
	comment: "Note",
	friction: "Reported friction",
};

let intentObserver;

export function bindObjectiveIntent(view) {
	intentObserver?.disconnect();
	intentObserver = undefined;
	const disclosure = view.querySelector(".objective-intent-disclosure");
	if (!disclosure) return;

	const intent = disclosure.previousElementSibling;
	const update = () => {
		disclosure.hidden =
			!disclosure.open && intent.scrollHeight <= intent.clientHeight;
	};
	update();
	disclosure.addEventListener("toggle", update);
	intentObserver = new ResizeObserver(update);
	intentObserver.observe(intent);
}

function resultProgress(objective, review) {
	const { acceptance, status, branch } = objective;
	const latest = objective.results.at(-1);
	if (!latest || !acceptance || acceptance.number !== latest.number) return "";
	const { number, checks, integrated, reviewObjective, reviewer, eligible } =
		acceptance;
	const summary = [
		`Result ${number}`,
		checks === "none" ? "No checks" : `Checks ${checks}`,
		pullRequestLabel(latest.pullRequest) || "No PR",
		integrated == null
			? ""
			: `${integrated ? "Integrated into" : "Not in"} local ${branch}`,
	]
		.filter(Boolean)
		.map((text) => `<span>${esc(text)}</span>`)
		.join("");
	const label = reviewLabel(acceptance);
	const reviewPath = `read?objective=${encodeURIComponent(objective.id)}&amp;number=${number}#reviewer`;
	const verdict =
		acceptance.review === "not_required"
			? esc(label)
			: `<a href="${reviewPath}">${esc(label)}</a>`;
	let next = "";
	if (review?.number !== number) {
		next = `Viewing earlier result ${review?.number}. <a href="${objectiveHref(objective.id, number)}">Open result ${number}</a>`;
	} else if (status !== "done" && status !== "stopped") {
		if (eligible) next = "Ready for your acceptance.";
		else if (acceptance.review === "changes_requested")
			next = `<a href="${reviewPath}">View findings and correction options</a>`;
		else if (acceptance.review === "correcting")
			next = "Waiting for a new result from the owner.";
		else if (status === "ready" && acceptance.review === "required")
			next = `<a href="${reviewPath}">Start an independent reviewer</a> before accepting.`;
		else if (
			status === "ready" &&
			["running", "queued"].includes(acceptance.review)
		)
			next =
				reviewer && reviewObjective
					? `<a href="${objectiveHref(reviewObjective)}">Open reviewer session</a>. No action needed now.`
					: `Waiting for the reviewer${reviewer ? ` ${esc(reviewer)}` : ""}. No action needed now.`;
		else if (
			status === "ready" &&
			["failed", "unconfirmed"].includes(acceptance.review)
		)
			next = `<a href="${reviewPath}">Check reviewer status</a>`;
		else next = esc(acceptance.reason);
	}
	return `<div class="result-progress" role="status">
		<div class="result-facts">${summary}</div>
		<div>${verdict}${next ? ` · ${next}` : ""}</div>
	</div>`;
}

function launchHint(ticket, parent, gate) {
	if (ticket?.error || ticket?.mode === "unattended")
		return esc(ticket.error || ticket.blocked);
	if (ticket?.state === "queued")
		return ticket.blocked
			? `Agent queued. ${gate.open ? esc(ticket.blocked) : "Waiting for prerequisites."}`
			: "Agent queued. You can launch it now.";
	if (ticket?.state === "claimed") return "Kiros is starting the agent.";
	if (parent)
		return `<a href="${esc(parent.path)}">Check launch permissions in the plan</a>.`;
	return gate.open ? "" : "Launch the agent once the prerequisites are met.";
}

function detailHeader(
	objective,
	{ review, parent, request, activity, ticket },
) {
	const intent = request?.text ?? objective.intent;
	const pendingDecision = blockingDecisions(objective.inbox).length > 0;
	const group = objectiveGroup(objective, pendingDecision);
	const phase =
		group === "decision"
			? "Needs decision"
			: (phases[objective.phase] ?? objective.phase);
	const phaseState =
		group === "review" && objective.phase === "needs_attention"
			? "failed"
			: group;
	const launch =
		objective.status === "queued"
			? launchHint(ticket, parent, objective.gate)
			: "";
	const intentId = `intent-${esc(objective.id)}`;
	const canComplete = canAccept(objective, review?.number);
	const canLaunch =
		!objective.owner?.address &&
		!(
			ticket?.mode === "manual" &&
			!ticket.error &&
			(ticket.state === "claimed" ||
				(ticket.state === "queued" && ticket.blocked))
		) &&
		objective.gate.open &&
		["active", "queued"].includes(objective.status);
	const controls = [
		objective.status === "queued" &&
			'<button class="btn" data-action="depend">Add prerequisite</button>',
		["queued", "active"].includes(objective.status) &&
			'<button class="btn" data-action="hold">Wait for my input</button>',
		["queued", "active", "ready", "needs_attention"].includes(
			objective.status,
		) && '<button class="btn" data-action="stop">Stop objective</button>',
		["queued", "stopped", "done"].includes(objective.status) &&
			'<button class="btn" data-action="delete">Delete objective</button>',
	]
		.filter(Boolean)
		.join("");
	return `<div class="detailHead">
		${parent ? `<a class="back" href="${esc(parent.path)}">${icon("arrow-left")}${esc(parent.title)}</a>` : `<button class="back" data-action="queue">${icon("arrow-left")}Objectives</button>`}
		<div class="topline"><span class="signal tone-${phaseState}">${statusIcon(phaseState)}${esc(phase)}</span></div>
		<h1>${esc(objective.title)}</h1>
		${resultProgress(objective, review)}
		${activity || launch ? `<p class="fine">${[esc(activity), launch].filter(Boolean).join(" · ")}</p>` : ""}
		${
			intent !== objective.title
				? `
			<p class="objective-intent" id="${intentId}">${attachedMessage(intent, request?.files ?? objective.files)}</p>
			<details class="objective-intent-disclosure" id="${intentId}-disclosure">
				<summary aria-controls="${intentId}"><span class="intent-more">Show more</span><span class="intent-less">Show less</span></summary>
			</details>`
				: ""
		}
		<div class="facts">
			${canComplete ? `<button class="btn primary" data-action="complete" data-review="${review.number}">Mark as done</button>` : ""}
			${canLaunch ? '<button class="btn primary" data-action="run">Launch agent</button>' : ""}
			${controls ? `<details id="objective-actions"><summary>Objective actions</summary><div class="respond">${controls}</div></details>` : ""}
		</div>
	</div>`;
}

function pipeline(steps, selected) {
	const done = steps.filter((s) => s.state === "done").length;
	const buttons = steps.map((s) => {
		const label = `${s.title} · ${stepStates[s.state][0]}`;
		return `<button class="stage" data-action="step" data-id="${esc(s.id)}" aria-label="${esc(label)}" aria-pressed="${s.id === selected}" title="${esc(label)}">
			<i class="seg ${s.state}"></i><span>${esc(s.title)}</span>
		</button>`;
	});
	return `<section class="pipeline"><div class="asideTitle"><h2>Pipeline</h2>
		${steps.length ? `<small>${done} of ${steps.length} ${steps.length === 1 ? "step" : "steps"} complete</small>` : ""}</div>
		<div class="stageGrid">${buttons.join("") || '<p class="fine">No plan recorded.</p>'}</div>
	</section>`;
}

function stepInspector(objective, steps, filter, selected) {
	const names = new Map(steps.map((s) => [s.id, s.title]));
	const questions = new Map(
		objective.inbox.map((item) => [item.ref, item.text]),
	);
	const counts = Object.entries(stepStates).map(([state, [label]]) => {
		const count = steps.filter((s) => s.state === state).length;
		if (!count) return "";
		return `<button class="filter" data-action="filter" data-id="${state}" aria-pressed="${state === filter}"><i class="point ${state}"></i>${count} ${label.toLowerCase()}</button>`;
	});
	const visible = steps.filter(
		(s) => !stepStates[filter] || s.state === filter,
	);
	const rows = visible.map((s) => {
		const [label] = stepStates[s.state];
		const prerequisites = s.waitingFor
			.map((id) => esc(names.get(id) ?? id))
			.join(", ");
		return `<div class="step ${s.id === selected ? "sel" : ""}" id="step-${esc(s.id)}" tabindex="-1">
			${statusIcon(s.state)}
			<div class="step-body">${esc(s.title)}
				${s.evidence ? `<p>${esc(s.evidence)}</p>` : ""}
				${prerequisites ? `<p>Waiting for · ${prerequisites}</p>` : ""}
				${s.decisions.map((ref) => `<p>Decision · ${esc(questions.get(ref) ?? ref)}</p>`).join("")}
			</div>
			<span class="status tone-${s.state}">${label}</span>
		</div>`;
	});
	return `<section><div class="asideTitle"><h2>${objective.status === "stopped" ? "Steps at stop" : "Steps"}</h2><small>${steps.length} total</small></div>
		<div class="filters">${counts.join("")}</div>${rows.join("") || '<p class="fine">No steps to display.</p>'}
	</section>`;
}

function checkResults({ checks, number }) {
	if (!checks.length)
		return '<p class="fine">No checks were configured for this review.</p>';
	return `<div class="review-checks">${checks
		.map(
			(check, index) => `<details id="check-${number}-${index}">
		<summary>${statusIcon(check.passed ? "done" : "failed")} ${check.passed ? "Passed" : "Failed"} · <code>${esc(check.command)}</code></summary>
		<pre>${esc(check.output || "No output.")}</pre>
	</details>`,
		)
		.join("")}</div>`;
}

function patchView(review) {
	if (!review.patch) return '<p class="fine">No files changed.</p>';
	// Large diffs stay available intact as a file, without adding them all to the DOM on refresh.
	const limit = 16000;
	const binary = review.patchEncoding === "base64";
	const preview = binary
		? '<p class="fine">This patch contains binary data.</p>'
		: `<pre>${esc(review.patch.slice(0, limit))}</pre>${review.patch.length > limit ? '<p class="fine">Preview limited to the first 16,000 characters.</p>' : ""}`;
	return `<details id="patch-${review.number}"><summary>Read patch</summary>${preview}</details>
		<button class="btn" data-action="patch">${icon("file-text")}Download patch</button>`;
}

export function downloadPatch(objective, review) {
	if (!review?.patch) return;
	const contents =
		review.patchEncoding === "base64"
			? Uint8Array.from(atob(review.patch), (char) => char.charCodeAt(0))
			: review.patch;
	const url = URL.createObjectURL(
		new Blob([contents], { type: "application/octet-stream" }),
	);
	const link = document.createElement("a");
	link.href = url;
	link.download = `${objective.id.replace(/[^\w.-]/g, "_")}-${review.number}.patch`;
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function mergeDecision({ risk, base, number }) {
	if (!risk) return "";
	const { reasons, disposition, policy } = risk;
	const eligible = disposition === "auto-merge-eligible";
	return `<section class="merge-decision" aria-labelledby="merge-decision-${number}">
		<h3 id="merge-decision-${number}">${eligible ? "Eligible for automatic merge" : "Human review required"}</h3>
		<p>${esc(reasons[0])}</p>
		${
			reasons.length > 1
				? `<details id="merge-reasons-${number}"><summary>More reasons (${reasons.length - 1})</summary><ul>${reasons
						.slice(1)
						.map((reason) => `<li>${esc(reason)}</li>`)
						.join("")}</ul></details>`
				: ""
		}
		<p class="fine">Compared with <code>${esc(base.slice(0, 9))}</code>.${eligible ? (policy.mode === "observe" ? " Observation mode only. Kiros won’t merge this PR." : " Required reviews, GitHub checks and branch rules still apply.") : ""}</p>
	</section>`;
}

function savedReview(objective, review) {
	if (!review) return "";
	const latest = objective.results.at(-1)?.number;
	const versions =
		objective.results.length > 1
			? objective.results
					.toReversed()
					.map(
						(result) =>
							`<button class="filter" id="version-${result.number}" data-action="review" data-id="${result.number}" aria-pressed="${result.number === review.number}">Review ${result.number}</button>`,
					)
					.join("")
			: "";
	const followUp = objective.followUp;
	let next = "";
	if (followUp?.review === review.number) {
		const delivery = {
			sent: "Sent",
			pending: "Pending delivery",
			unconfirmed: "Delivery unconfirmed",
		}[followUp.dispatch];
		next = `<div class="review-follow"><b>Follow-up requested</b><p>${attachedMessage(followUp.text, objective.files)}</p><p class="fine">${esc(delivery)}</p>
			${objective.status !== "stopped" && followUp.dispatch === "pending" && !followUp.answer && !followUp.playbook ? '<button class="btn" data-action="follow" data-retry="true">Retry delivery</button>' : ""}
			${followUp.answer ? `<button class="btn" data-action="review" data-id="${followUp.answer}">Read review ${followUp.answer}</button>` : ""}
		</div>`;
	} else if (objective.status !== "stopped" && latest === review.number) {
		next =
			'<button class="btn" data-action="follow">Request follow-up</button>';
	}
	const prLink =
		review.url && /^https?:\/\//i.test(review.url)
			? `<a class="btn" href="${esc(review.url)}" target="_blank" rel="noopener noreferrer">Open pull request</a>`
			: "";
	const prStatus = pullRequestLabel(
		objective.results.find((result) => result.number === review.number)
			?.pullRequest ?? review.pullRequest,
	);
	const artifacts = review.deliverables.map((item, index) =>
		item.body
			? `<details id="artifact-${review.number}-${index}"><summary>${esc(item.title ?? kinds[item.kind] ?? item.kind)}</summary><div class="review-text" id="artifact-body-${review.number}-${index}">${item.bodyHtml ?? esc(item.body)}</div></details>`
			: "",
	);
	const markdown = `<div class="review-text" id="review-body-${review.number}">${review.reviewHtml ?? esc(review.review)}</div>`;
	const htmlPath = review.htmlPath && esc(review.htmlPath);
	const actions =
		htmlPath || prLink || prStatus
			? `<div class="filters review-links" role="group" aria-label="Review actions">
			${htmlPath ? `<a class="btn" href="${htmlPath}" target="_blank" rel="noopener noreferrer">Open full page</a>` : ""}
			${prLink}${prStatus ? `<span class="fine">${esc(prStatus)}</span>` : ""}
			${
				htmlPath
					? `<a class="btn" href="read?objective=${encodeURIComponent(objective.id)}&amp;number=${review.number}">Read with feedback</a>
			<button class="btn" data-action="copy-review-link">Copy link</button>
			<a class="btn" href="${htmlPath}&amp;download=1" download>Download HTML</a>`
					: ""
			}
		</div>`
			: "";
	const content = htmlPath
		? `<iframe class="review-frame" title="HTML review ${review.number}" src="${htmlPath}" sandbox="allow-popups allow-popups-to-escape-sandbox"></iframe>
		<details id="review-markdown-${review.number}"><summary>Markdown review</summary>${markdown}</details>`
		: markdown;
	return `<section class="saved-review" id="review-${review.number}"><div class="asideTitle"><h2>Review ${review.number}</h2><small>Commit <code>${esc(review.head.slice(0, 9))}</code></small></div>
		${versions ? `<div class="filters" aria-label="Review versions"><span class="fine">History</span>${versions}</div>` : ""}
		${!canAccept(objective, review.number) && review.stale ? '<p class="tone-blocked">The checkout has changed since verification.</p>' : ""}
		${!canAccept(objective, review.number) && review.stale === null ? '<p class="fine">The verified checkout is unavailable.</p>' : ""}
		${review.followUpOf ? `<p class="fine">Follow-up to review ${review.followUpOf}</p>` : ""}
		${mergeDecision(review)}${actions}${!htmlPath ? `<p><a class="btn" href="read?objective=${encodeURIComponent(objective.id)}&amp;number=${review.number}">Review result and feedback</a></p>` : ""}${content}${artifacts.join("")}
		${checkResults(review)}${patchView(review)}${next}
	</section>`;
}

function executionFeed(objective, objectives) {
	// Kiros orders notes within their own stream. Decisions and signals have separate histories.
	const notes = objective.notes.map(
		(note) =>
			`<div class="evt"><b>${esc(labels[note.kind] ?? note.kind)}</b><p>${attachedMessage(note.text, note.files)}</p>${attachedFiles(note.files)}</div>`,
	);
	const decisions = objective.inbox.filter(
		(entry) => entry.kind === "decision" && entry.answer != null,
	);
	const activity = objective.inbox.filter((entry) => entry.kind !== "decision");
	const signals = objective.signals.map(
		(signal) =>
			`<div class="evt"><b>${esc(signal.name)}</b><p>${esc(signal.evidence)}</p></div>`,
	);
	const prerequisites = objective.gate.waitsFor.map((edge, index) => {
		const met = objective.gate.proofs.some(
			(p) => p.id === edge.id && p.when === edge.when,
		);
		const title =
			objectives.find((job) => job.id === edge.id)?.title || edge.id;
		const condition = conditions[edge.when] ?? edge.when;
		const reason = objective.gate.reasons
			.find((reason) => reason.startsWith(`${edge.id}: `))
			?.slice(edge.id.length + 2);
		return `<div class="prerequisite"><div><a href="#objective/${encodeURIComponent(edge.id)}">${esc(title)}</a>
 <p class="fine">${met ? "Satisfied" : "Waiting"} · ${esc(condition)}${!met && reason ? ` (${esc(reason)})` : ""}</p></div>
 ${objective.status === "queued" ? `<button class="btn" data-action="remove-dependency" data-id="${index}">Remove</button>` : ""}</div>`;
	});
	return `<section class="feed"><div class="asideTitle"><h2>Execution log</h2></div>
		${prerequisites.length ? `<section class="prerequisites"><strong>Objective prerequisites</strong>${prerequisites.join("")}</section>` : ""}
		${objective.status === "stopped" ? "" : `<button class="btn note" data-action="context">${icon("plus")}Add context</button>`}
		${notes.join("")}
		${activity.length ? `<details class="feed-details" id="objective-updates"><summary>Updates and suggestions · ${activity.length}</summary>${activity.map((entry) => inboxItem(entry, objective, false)).join("")}</details>` : ""}
		${decisions.length ? `<details class="feed-details" id="recorded-decisions"><summary>Recorded decisions · ${decisions.length}</summary>${decisions.map((d) => `<div class="evt"><b>${esc(d.text)}</b><p>${attachedMessage(d.answer, d.files)}</p>${attachedFiles(d.files)}</div>`).join("")}</details>` : ""}
		${signals.length ? `<details class="feed-details" id="signals"><summary>Signals · ${signals.length}</summary>${signals.join("")}</details>` : ""}
	</section>`;
}

export const conditions = {
	ready: "Review available",
	done: "Review accepted",
	merged: "PR merged",
	integrated: "Commit in starting history",
};

export function objectiveView(objective, options) {
	const { filter, step, review, workerList, objectives, request } = options;
	const steps = objective.plan?.steps ?? [];
	const decisions = blockingDecisions(objective.inbox);
	return `${detailHeader(objective, options)}
		<div id="objective-body">
			${decisions.length ? `<section class="objective-decisions" aria-labelledby="objective-decisions"><h2 id="objective-decisions">Blocking decisions</h2>${decisions.map((entry) => inboxItem(entry, objective, false)).join("")}</section>` : ""}
			${savedReview(objective, review)}
			${request ? `<details id="objective-background" class="feed-details"><summary>Original request and triage</summary><p class="message-text">${attachedMessage(objective.intent, objective.files)}</p>${attachedFiles(objective.files)}<p>${esc(request.route?.rationale)}</p>${request.triage ? `<a href="#objective/${encodeURIComponent(request.triage.objective)}">Open triage session</a>` : ""}</details>` : ""}
 ${pipeline(steps, step)}
			<div class="split">${executionFeed(objective, objectives)}<aside class="inspector">${stepInspector(objective, steps, filter, step)}
				<details id="worker-sessions"><summary>Worker sessions</summary>${workersPanel(workerList)}</details>
			</aside></div>
		</div>`;
}
