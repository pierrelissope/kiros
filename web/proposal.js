import { messageTitle } from "./message-editor.js";
import { conditions } from "./objective.js";
import { esc, icon, objectiveHref } from "./ui.js";

function requirement(keys, key, edge = {}) {
	const signal = edge.when?.startsWith("signal:");
	const types = { ...conditions, signal: "Named signal" };
	const options = (entries, selection) =>
		entries
			.map(
				([value, name]) =>
					`<option value="${esc(value)}" ${value === selection ? "selected" : ""}>${esc(name)}</option>`,
			)
			.join("");
	return `<div class="proposal-edge">
		<label>Wait for <select required name="dependency">
			<option value="">Select objective</option>
			${options(
				keys.filter((id) => id !== key).map((id) => [id, id]),
				edge.id,
			)}
		</select></label>
		<label>Until <select name="condition">${options(Object.entries(types), signal ? "signal" : edge.when)}</select></label>
		<label ${signal ? "" : "hidden"}>Signal name <input name="signal" ${signal ? "required" : "disabled"} pattern="[A-Za-z0-9_\\-]{1,80}" value="${signal ? esc(edge.when.slice(7)) : ""}"></label>
		<button class="btn" type="button" data-remove-edge>Remove dependency</button>
	</div>`;
}

function memberFields(member, keys) {
	return `<fieldset class="proposal-member" data-key="${esc(member.key)}">
		<legend>${esc(member.key)}</legend>
		<label>Objective<textarea rows="2" name="intent" required>${esc(member.intent)}</textarea></label>
		<label>Acceptance criteria<textarea rows="2" name="acceptance" required>${esc(member.acceptance)}</textarea></label>
		<label>Target acceptance command <input name="check" value="${esc(member.check ?? "")}"></label>
		${member.waitsFor.map((edge) => requirement(keys, member.key, edge)).join("")}
		<button class="btn" type="button" data-add-edge ${keys.length < 2 ? "disabled" : ""}>Add dependency</button>
	</fieldset>`;
}

export function proposalEditor(graph) {
	const keys = graph.members.map(({ key }) => key);
	return `<label>Initiative title<input name="title" required value="${esc(graph.title)}"></label>
	<p>Each objective waits for all its prerequisites. If you save a proposal, the current plan stays in effect until you approve the new revision.</p>
	${graph.members.map((member) => memberFields(member, keys)).join("")}
	<fieldset class="proposal-member">
		<legend>Combined target acceptance</legend>
		${(graph.scenarios?.length ? graph.scenarios : [{}])
			.map(
				(scenario) => `<div data-qa-scenario>
			<label>Original criterion <input name="criterion" value="${esc(scenario.criterion ?? "")}"></label>
			<label>Expected behavior <input name="expected" value="${esc(scenario.expected ?? "")}"></label>
			<label>Command <input name="command" value="${esc(scenario.command ?? "")}"></label>
		</div>`,
			)
			.join("")}
	</fieldset>`;
}

export function bindProposal(form) {
	if (!form) return;
	form.onclick = ({ target }) => {
		const add = target.closest("[data-add-edge]");
		if (add) {
			const keys = Array.from(
				form.querySelectorAll(".proposal-member[data-key]"),
				(item) => item.dataset.key,
			);
			add.insertAdjacentHTML(
				"beforebegin",
				requirement(keys, add.closest("fieldset").dataset.key),
			);
			add.previousElementSibling.querySelector("select").focus();
		}
		if (target.closest("[data-remove-edge]")) {
			const fieldset = target.closest("fieldset");
			target.closest(".proposal-edge").remove();
			fieldset.querySelector("[data-add-edge]").focus();
		}
	};
	form.onchange = ({ target }) => {
		if (target.name !== "condition") return;
		const signal = target.closest(".proposal-edge").querySelector("input");
		const enabled = target.value === "signal";
		signal.closest("label").hidden = !enabled;
		signal.required = enabled;
		signal.disabled = !enabled;
	};
}

export function readProposal(form, graph) {
	const members = Array.from(
		form.querySelectorAll(".proposal-member[data-key]"),
		(member) => {
			const waitsFor = Array.from(
				member.querySelectorAll(".proposal-edge"),
				(row) => {
					const when = row.querySelector("[name=condition]").value;
					return {
						id: row.querySelector("[name=dependency]").value,
						when:
							when === "signal"
								? `signal:${row.querySelector("input").value}`
								: when,
					};
				},
			);
			return {
				key: member.dataset.key,
				intent: member.elements.namedItem("intent").value,
				acceptance: member.elements.namedItem("acceptance").value,
				...(member.elements.namedItem("check").value.trim() && {
					check: member.elements.namedItem("check").value,
				}),
				waitsFor,
			};
		},
	);
	const scenarios = Array.from(
		form.querySelectorAll("[data-qa-scenario]"),
		(row, index) => {
			const fields = Object.fromEntries(
				[...row.querySelectorAll("input")].map((input) => [
					input.name,
					input.value.trim(),
				]),
			);
			return { ...graph.scenarios?.[index], ...fields };
		},
	).filter(
		(scenario) => scenario.criterion || scenario.expected || scenario.command,
	);
	return {
		...graph,
		title: form.elements.namedItem("title").value,
		members,
		scenarios,
	};
}

const memberStates = {
	active: "In progress",
	done: "Accepted",
	executing: "In progress",
	framing: "Planning",
	needs_attention: "Verification failed",
	queued: "Queued",
	ready: "Ready for review",
	routing: "Planning",
	stopped: "Stopped",
	waiting: "Waiting",
};

function dependencyLabel(when) {
	return conditions[when] ?? when.replace(/^signal:/, "Signal ");
}

function planObjectives(graph, members, outcomes = []) {
	const byKey = new Map(graph.members.map((member) => [member.key, member]));
	const live = new Map(members.map((member) => [member.key, member]));
	const keysById = new Map(members.map(({ id, key }) => [id, key]));
	const title = (key) => messageTitle(byKey.get(key)?.intent ?? key);
	const ordered = new Set();
	function add(key) {
		if (ordered.has(key)) return;
		for (const edge of byKey.get(key).waitsFor) add(edge.id);
		ordered.add(key);
	}
	for (const { key } of graph.members) add(key);

	return `<ol class="plan-objectives">${[...ordered]
		.map((key) => {
			const proposed = byKey.get(key);
			const member = live.get(key);
			const state = member && (memberStates[member.phase] ?? member.phase);
			const number = member?.results.at(-1)?.number;
			const dispatchBlock =
				member &&
				outcomes.find(({ objective }) => objective === member.id)?.outcome
					?.blocked;
			const blockers = member?.gate.reasons.length
				? member.gate.reasons
				: dispatchBlock
					? [dispatchBlock]
					: [];
			const describe = (message) =>
				message.replace(/initiative-[a-f0-9]{64}/g, (id) => {
					const key = keysById.get(id);
					return key ? title(key) : id;
				});
			return `<li>
			<div class="assignment-title">
				<h3>${member ? `<a href="${objectiveHref(member.id)}">${esc(member.title)}</a>` : esc(title(key))}</h3>
				${state ? `<span class="assignment-phase">${esc(state)}</span>` : ""}
			</div>
			${proposed.intent !== (member?.title ?? title(key)) ? `<p class="message-text">${esc(proposed.intent)}</p>` : ""}
			<p><strong>Acceptance</strong> ${esc(proposed.acceptance)}</p>
			<p class="plan-dependencies">${proposed.waitsFor.length ? `Waits for ${proposed.waitsFor.map((edge) => `${esc(title(edge.id))}${edge.when === "integrated" ? ` to be integrated into ${esc(graph.target)}` : ` · ${esc(dependencyLabel(edge.when))}`}`).join(" + ")}` : "No prerequisites"}</p>
			${blockers.length ? `<ul class="assignment-blockers">${blockers.map((reason) => `<li>${esc(describe(reason))}</li>`).join("")}</ul>` : ""}
			${number ? `<a href="${objectiveHref(member.id, number)}">Read review ${number}</a>` : ""}
		</li>`;
		})
		.join("")}</ol>`;
}

function targetChecks(qaPlan) {
	return `<fieldset class="proposal-member plan-checks">
		<legend>Target QA authorization</legend>
		${qaPlan.projectChecks.length ? `<div><p><strong>Project checks</strong></p><ul>${qaPlan.projectChecks.map((command) => `<li><code>${esc(command)}</code></li>`).join("")}</ul></div>` : ""}
		${qaPlan.scenarios.map((scenario) => `<div><p><strong>${esc(scenario.criterion)}</strong>${scenario.expected === scenario.criterion ? "" : `<br>Expected ${esc(scenario.expected)}`}</p><code>${esc(scenario.command)}</code></div>`).join("")}
		${qaPlan.missing.length ? `<ul class="assignment-blockers">${qaPlan.missing.map((reason) => `<li>${esc(reason)}</li>`).join("")}</ul>` : ""}
		<label><input name="authorizeQa" type="checkbox" ${qaPlan.authorized ? "checked" : ""} ${qaPlan.missing.length ? "disabled" : ""}> Authorize these exact target QA commands for revision ${qaPlan.revision}</label>
	</fieldset>`;
}

function authorizePlan(current, proposal) {
	const { coordinator, qaPlan } = current;
	const grant = proposal.approval ? current.grant : null;
	return `<form class="initiative-form" data-initiative-action="initiative.begin" data-qa-commands="${esc(JSON.stringify(qaPlan.commands))}" data-id="${esc(current.id)}" data-revision="${proposal.revision}">
		${targetChecks(qaPlan)}
		${proposal.approval ? "" : '<label>Approval evidence <input name="evidence" required placeholder="What are you approving?"></label>'}
		<label><input name="authorizeMembers" type="checkbox" ${grant?.members ? "checked" : ""}> Authorize owners and corrections for this revision</label>
		<label><input name="authorizeReviews" type="checkbox" ${grant?.reviews ? "checked" : ""}> Authorize independent reviewer launches for this revision</label>
		<details id="plan-runtime">
			<summary>Coordinator runtime</summary>
			<p>Coordinator ${esc(proposal.graph.coordinator)}</p>
			<label>Coordinator runtime <select name="runtime">
				<option value="codex" ${coordinator?.runtime !== "claude" ? "selected" : ""}>Codex</option>
				<option value="claude" ${coordinator?.runtime === "claude" ? "selected" : ""}>Claude</option>
			</select></label>
		</details>
		<div><button class="btn primary" type="submit">${proposal.approval ? "Start or resume coordinator" : `Approve revision ${proposal.revision} and start coordinator`}</button></div>
	</form>`;
}

function qaOutcome(entry) {
	if (entry.blockedBy)
		return `Not run. Blocked by <code>${esc(entry.blockedBy)}</code>.`;
	if (entry.passed) return "Passed";
	return entry.prerequisiteFailed ? "Preparation failed" : "Failed";
}

function targetQa(current, proposal) {
	const { qa, qaPlan, members } = current;
	const latest = qa.history[0];
	const scenarioFailed = latest?.acceptance.some(
		(entry) => !entry.passed && !entry.blockedBy,
	);
	const failedChecks =
		latest?.checks.filter((check) => !check.passed && !check.blockedBy) ?? [];
	const canCorrect =
		proposal.approval &&
		latest?.revision === proposal.revision &&
		!latest.passed &&
		failedChecks.length &&
		(scenarioFailed || !failedChecks.some((check) => check.prerequisiteFailed));
	return `<section class="plan-qa" aria-labelledby="plan-qa">
		<h2 id="plan-qa">Target QA</h2>
		<p>${qa.closed ? "Verified on target" : latest ? "Plan remains open" : "Waiting for combined verification"}</p>
		${qa.reason ? `<p class="plan-blocker">${esc(qa.reason)}</p>` : ""}
		${
			proposal.approval && !qa.closed
				? `<form class="initiative-form" data-initiative-action="initiative.qa" data-id="${esc(current.id)}" data-revision="${proposal.revision}">
			${qaPlan.authorized ? "" : "<p>Authorize the target QA commands in Plan controls.</p>"}
			<button class="btn${qa.closed ? "" : " primary"}" type="submit" ${qaPlan.authorized ? "" : "disabled"}>Verify target commit</button>
		</form>`
				: ""
		}
		${
			canCorrect
				? `<form class="initiative-form" data-initiative-action="initiative.correct" data-id="${esc(current.id)}" data-revision="${proposal.revision}" data-attempt="${latest.number}">
			<label>Affected objective <select name="member">${members.map((member) => `<option value="${esc(member.key)}">${esc(member.title)}</option>`).join("")}</select></label>
			<label>Target QA correction <textarea rows="3" name="correction" required></textarea></label>
			<div><button class="btn" type="submit">Request and start target correction</button></div>
		</form>`
				: ""
		}
		${
			qa.history.length
				? `<details id="qa-history" ${qa.closed ? "" : "open"}><summary>Target QA history</summary>
			<ol>${qa.history
				.map(
					(run) => `<li>
				<strong>${esc(run.target)} · <code>${esc(run.commitHash.slice(0, 9))}</code> · ${run.passed ? "Passed" : "Unsuccessful"}</strong>
				<ul>${run.acceptance.map((entry) => `<li>${esc(entry.criterion)} · ${qaOutcome(entry)}${entry.observed ? `<p>${esc(entry.observed)}</p>` : ""}</li>`).join("")}</ul>
				<details id="qa-run-${run.number}"><summary>Checks and output</summary>
					<ul>${run.checks.map((check) => `<li><code>${esc(check.command)}</code> · ${qaOutcome(check)}${check.output ? `<pre>${esc(check.output)}</pre>` : ""}</li>`).join("")}</ul>
				</details>
			</li>`,
				)
				.join("")}</ol>
		</details>`
				: ""
		}
	</section>`;
}

function planHistory(current) {
	return `<details id="plan-history">
		<summary>Plan revision history</summary>
		${current.revisions
			.map(
				({
					revision,
					graph,
					approval,
				}) => `<details id="initiative-revision-${revision}">
			<summary>Revision ${revision} · ${approval ? "Approved" : "Proposed"}</summary>
			<p>${esc(graph.title)} · Target <code>${esc(graph.target)}</code> · Coordinator ${esc(graph.coordinator)}</p>
			${approval ? `<p>${esc(approval)}</p>` : ""}
			${planObjectives(graph, [])}
			<ul>${graph.members
				.filter((member) => member.check)
				.map(
					(member) =>
						`<li>${esc(messageTitle(member.intent))} · <code>${esc(member.check)}</code></li>`,
				)
				.join("")}</ul>
			<ul>${graph.scenarios?.map(({ criterion, expected, command }) => `<li>${esc(criterion)}${expected === criterion ? "" : ` · ${esc(expected)}`} · <code>${esc(command)}</code></li>`).join("") ?? ""}</ul>
		</details>`,
			)
			.join("")}
	</details>`;
}

export function planView(current, request, requestLink) {
	const [proposal] = current.revisions;
	const active = current.revisions.find((revision) => revision.approval);
	const { coordinator, members, qa } = current;
	const approved = !!proposal.approval;
	const accepted = members.filter(({ status }) => status === "done").length;
	const ready =
		approved && !qa.closed
			? members.find(
					(member) => member.status === "ready" && member.results.length,
				)
			: null;
	const needsCoordinator =
		approved &&
		!qa.closed &&
		!coordinator?.terminal &&
		members.some(
			(member) => member.status === "queued" && !member.owner?.address,
		);
	const blocked =
		approved && !qa.closed
			? members.find((member) => member.gate.reasons.length)
			: null;
	const prerequisite = blocked?.gate.waitsFor.find(
		(edge) =>
			!blocked.gate.proofs.some(
				(proof) => proof.id === edge.id && proof.when === edge.when,
			),
	);
	const dependency =
		prerequisite && members.find((member) => member.id === prerequisite.id);

	return `<section class="initiative-page request-page">
		<a class="back" href="${requestLink ?? "#requests"}">${icon("arrow-left")}${requestLink ? "Back to request" : "All requests"}</a>
		<header class="request-header">
			<div><h1>${esc(proposal.graph.title)}</h1>
				<p>${!approved ? "Awaiting approval" : qa.closed ? "Plan verified" : `${accepted} of ${members.length} objectives accepted`} · Revision ${proposal.revision} · Target <code>${esc(proposal.graph.target)}</code></p>
			</div>
		</header>
		${request?.route?.rationale ? `<p>${esc(request.route.rationale)}</p>` : ""}
		${!approved ? '<p class="plan-next">Review the objectives, dependencies and target checks before approving.</p>' : ""}
		${ready && !needsCoordinator ? `<p class="plan-next"><a href="${objectiveHref(ready.id, ready.results.at(-1).number)}">Review ${esc(ready.title)}</a></p>` : ""}
		${
			needsCoordinator
				? `<p class="plan-next"><button type="button" class="btn" data-action="show-plan-controls">Open Plan controls</button> Choose Start or resume coordinator to start queued objectives.</p>`
				: !ready && blocked
					? `<p class="plan-next"><a href="${objectiveHref(blocked.id)}">${esc(blocked.title)}</a> is blocked.${dependency ? ` It waits for <a href="${objectiveHref(dependency.id)}">${esc(dependency.title)}</a>${prerequisite.when === "integrated" ? " to be integrated" : ""}.` : " See what it needs below."}</p>`
					: ""
		}
		<h2>Objectives</h2>
		${planObjectives(proposal.graph, approved ? members : [], coordinator?.outcomes)}
		${
			!approved && active
				? `<details id="active-plan"><summary>Approved work · Revision ${active.revision} · ${accepted} of ${members.length} accepted</summary>
			${planObjectives(active.graph, members, coordinator?.outcomes)}
		</details>`
				: ""
		}
		${approved ? targetQa(current, proposal) : ""}
		${
			approved
				? `<details id="plan-controls" ${!coordinator?.terminal && !qa.closed ? "open" : ""}><summary>Plan controls</summary>
			${authorizePlan(current, proposal)}
			${coordinator ? `<p><a href="${objectiveHref(coordinator.objective)}">Open coordinator session</a> · ${esc(coordinator.terminal ?? "queued")} · Event ${coordinator.cursor}</p>` : ""}
		</details>`
				: `<h2>Review and approve the plan</h2>${authorizePlan(current, proposal)}`
		}
		<details id="initiative-edit">
			<summary>Revise proposal</summary>
			<form class="initiative-form" data-initiative-action="initiative.propose" data-id="${esc(current.id)}" data-revision="${proposal.revision}" data-request="${esc(current.request)}">
				${proposalEditor(proposal.graph)}
				<div><button class="btn" type="submit">Save new proposal revision</button></div>
			</form>
		</details>
		${!approved && qa.history.length ? targetQa(current, proposal) : ""}
		${planHistory(current)}
	</section>`;
}
