import { esc, icon, statusIcon } from "./ui.js";

const kinds = {
	decision: ["Decision", "chat-circle-dots"],
	notice: ["Notification", "tray"],
	improvement: ["Suggested practice", "file-text"],
};

const priorities = {
	critical: "Critical",
	normal: "Normal",
	routine: "Routine",
};

function actionButton(entry, action, label, primary = false) {
	return `<button type="button" class="btn${primary ? " primary" : ""}" data-action="inbox-${action}" data-id="${esc(entry.ref)}">${label}</button>`;
}

function itemActions(entry, objective) {
	if (entry.answer != null) return "";
	if (entry.kind === "notice")
		return actionButton(entry, "read", "Mark as read");
	if (entry.kind === "improvement") {
		return (
			actionButton(entry, "practice", "Choose an action", true) +
			actionButton(entry, "commit", "Link a merged fix")
		);
	}
	if (entry.status === "expired" || entry.status === "rejected") {
		return actionButton(entry, "renew", "Reopen decision", true);
	}
	const hasOptions = Boolean(entry.options?.length);
	return (
		(hasOptions
			? actionButton(entry, "choose", "Choose an option", true)
			: "") +
		actionButton(entry, "answer", "Write an answer", !hasOptions) +
		(objective?.ownerRuntime || objective?.owner
			? actionButton(entry, "clarify", "Ask Question")
			: "") +
		actionButton(entry, "reject", "Reject")
	);
}

function decisionScope(entry, objective) {
	if (entry.kind !== "decision" || entry.answer != null) return "";
	if (!entry.blocks?.length) return "This decision blocks the objective.";
	const steps = objective?.plan?.steps ?? [];
	// The engine also marks dependent steps with the decision reference.
	const blocked = steps.filter((step) => step.decisions?.includes(entry.ref));
	const titles = blocked.length
		? blocked.map((step) => step.title)
		: entry.blocks.map(
				(id) => steps.find((step) => step.id === id)?.title ?? id,
			);
	return `${titles.length === 1 ? "Blocked step" : "Blocked steps"} · ${titles.join(" · ")}`;
}

export function inboxItem(entry, objective, showLink = true) {
	const [kind, glyph] = kinds[entry.kind];
	const status = {
		expired: "Expired",
		rejected: "Rejected",
		answered: "Handled",
	}[entry.status];
	const cueState =
		entry.kind === "decision"
			? entry.answer != null
				? "done"
				: entry.status === "expired" || entry.status === "rejected"
					? "failed"
					: "decision"
			: "";
	const scope = decisionScope(entry, objective);
	const link = showLink
		? `<a href="#objective/${esc(encodeURIComponent(entry.objective))}">${esc(objective?.title || entry.objective)} ${icon("arrow-up-right")}</a>`
		: "";
	const hasEvidence = entry.evidence && entry.evidence !== "Unspecified";
	const facts = [
		["Priority", priorities[entry.priority]],
		["Category", entry.category],
		["Decision owner", entry.kind === "decision" ? entry.owner : ""],
		[
			"Expires",
			entry.expiresAt ? new Date(entry.expiresAt).toLocaleString("en") : "",
		],
	];
	return `<section class="inbox-entry" id="entry-${esc(entry.ref)}">
		<div class="inbox-byline">${cueState ? statusIcon(cueState) : icon(glyph)} <span>${kind}</span>
			${entry.priority === "critical" ? '<strong class="tone-decision">Critical</strong>' : ""}
			${status ? `<span>· ${status}</span>` : ""}${link}
		</div>
		<h3>${esc(entry.text)}</h3>
		${scope ? `<p class="fine">${esc(scope)}</p>` : ""}
		${hasEvidence ? `<p class="inbox-copy">${esc(entry.evidence)}</p>` : ""}
		${entry.recommendation ? `<p class="inbox-copy"><b>Recommendation</b> · ${esc(entry.recommendation)}</p>` : ""}
		${entry.reason ? `<p class="inbox-copy"><b>Reason</b> · ${esc(entry.reason)}</p>` : ""}
		${entry.answer != null ? `<p class="inbox-copy"><b>Answer</b> · ${esc(entry.answer)}</p>` : ""}
		${objective?.status === "stopped" ? "" : `<div class="respond">${itemActions(entry, objective)}</div>`}
		<details id="request-${esc(entry.ref)}"><summary>Request details</summary><dl class="inbox-facts">
			${facts
				.filter(([, value]) => value)
				.map(([label, value]) => `<dt>${label}</dt><dd>${esc(value)}</dd>`)
				.join("")}
		</dl></details>
	</section>`;
}

export function blockingDecisions(items) {
	return items.filter(
		(entry) => entry.kind === "decision" && entry.answer == null,
	);
}

export function inboxView(items, objectives) {
	const byId = new Map(
		objectives.map((objective) => [objective.id, objective]),
	);
	const decisions = blockingDecisions(items);
	const notices = items.filter((item) => item.kind === "notice");
	const suggestions = items.filter((item) => item.kind === "improvement");
	const render = (entries) =>
		entries
			.map((entry) => inboxItem(entry, byId.get(entry.objective)))
			.join("");
	return `<div class="head"><h1>Inbox</h1></div>
	<div class="inbox inbox-layout">
		<section aria-labelledby="blocking-decisions"><h2 id="blocking-decisions">Blocking decisions <span class="total">${decisions.length}</span></h2>
			${render(decisions) || '<p class="inbox-empty">No decisions are blocking work.</p>'}
		</section>
		<details id="notifications"><summary>Updates <span class="total">${notices.length}</span></summary>
			${render(notices) || '<p class="inbox-empty">No unread updates.</p>'}
		</details>
		<details id="practice-suggestions"><summary>Practice suggestions <span class="total">${suggestions.length}</span></summary>
			${render(suggestions) || '<p class="inbox-empty">No pending suggestions.</p>'}
		</details>
	</div>`;
}

function decisionReceipt(result) {
	const outcome =
		{
			answered: "Answer saved. Decision closed.",
			rejected: "Request rejected. The decision still blocks work.",
			expired: "Decision expired. You can reopen it from the inbox.",
		}[result.status] ?? "Decision saved.";
	const delivery = {
		sent: "Kiros notified the agent.",
		no_owner: "Kiros found no owner session to notify.",
		unavailable:
			"The terminal is unavailable. Send the same answer again when it reconnects.",
		unconfirmed:
			"Kiros could not confirm delivery. Check the agent’s terminal.",
	}[result.notification?.state];
	return [outcome, delivery].filter(Boolean).join(" ");
}

export function inboxAction(action, entry, ui) {
	const base = { ref: entry.ref, revision: entry.revision };
	const form = (title, fields, submit, handler, explanation = "") =>
		ui.form(
			{
				title,
				fields,
				submit,
				description: [entry.text, explanation].filter(Boolean).join("\n\n"),
				attach: ["inbox-choose", "inbox-answer", "inbox-reject"].includes(
					action,
				),
			},
			handler,
		);
	const resolve = async (params) => {
		const submit = () => ui.api("inbox.resolve", { ...base, ...params });
		try {
			return await submit();
		} catch (error) {
			if (entry.kind !== "decision" || !(error instanceof TypeError))
				throw error;
			// A lost response can follow a successful write. The same ref, revision
			// and answer are idempotent, including the notification to the owner.
			await new Promise((resolve) => setTimeout(resolve, 500));
			try {
				return await submit();
			} catch (retryError) {
				if (!(retryError instanceof TypeError)) throw retryError;
				throw Error(
					"Could not confirm your answer. Check that Kiros Web is running, then check the decision in Inbox before submitting again.",
				);
			}
		}
	};
	switch (action) {
		case "inbox-choose":
		case "inbox-answer": {
			const choosing = action === "inbox-choose";
			const field = choosing
				? {
						name: "answer",
						label: "Answer",
						type: "select",
						required: true,
						options: [
							{ value: "", label: "Choose an answer" },
							...entry.options.map((value) => ({ value, label: value })),
						],
					}
				: {
						name: "answer",
						label: "Your answer",
						type: "textarea",
						required: true,
					};
			return form(
				choosing ? "Choose an option" : "Write an answer",
				[field],
				"Resolve decision",
				async ({ answer, fileIds }) =>
					decisionReceipt(
						await resolve({
							answer,
							fileIds,
							...(choosing ? {} : { custom: true }),
						}),
					),
				"Your answer removes this block. Kiros notifies the owner if available. Choose Reject to keep work blocked and explain why.",
			);
		}
		case "inbox-reject":
			return form(
				"Reject request",
				[
					{
						name: "answer",
						label: "Reason for rejection",
						type: "textarea",
						required: true,
					},
				],
				"Reject",
				async ({ answer, fileIds }) =>
					decisionReceipt(
						await resolve({ answer, fileIds, outcome: "rejected" }),
					),
				"The affected steps stay blocked until you reopen the decision and answer it.",
			);
		case "inbox-renew":
			return form(
				"Reopen decision",
				[],
				"Reopen",
				async () => {
					await ui.api("decision.renew", base);
					return "Decision reopened. You can now submit an answer.";
				},
				"This reopens the request and clears its expiry date.",
			);
		case "inbox-read":
			return form("Mark notification as read", [], "Mark as read", async () => {
				await resolve({ answer: "Read" });
				return "Notification marked as read.";
			});
		case "inbox-practice":
			return form(
				"Review suggested practice",
				[
					{
						name: "answer",
						label: "Action",
						type: "select",
						required: true,
						options: [
							{ value: "", label: "Choose an action" },
							{ value: "private", label: "Adopt for me in this clone" },
							{ value: "project", label: "Add to project practices" },
							{ value: "decline", label: "Decline the suggestion" },
						],
					},
				],
				"Save",
				async ({ answer }) => {
					await resolve({ answer });
					return {
						private: "Personal practice saved.",
						project: "Project practices updated.",
						decline: "Suggestion declined.",
					}[answer];
				},
			);
		case "inbox-commit":
			return form(
				"Link a merged fix",
				[
					{
						name: "commit",
						label: "Full commit hash of the merged fix",
						type: "text",
						required: true,
					},
				],
				"Link commit",
				async ({ commit }) => {
					await resolve({ answer: "implemented", commit });
					return "Merged fix linked to the suggestion.";
				},
			);
		default:
			throw Error("Unknown inbox action.");
	}
}
