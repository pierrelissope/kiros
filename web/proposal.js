import { conditions } from "./objective.js";
import { esc } from "./ui.js";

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
	<p>Every dependency must be satisfied. Saving a proposal leaves the current approved work in place until the new revision is approved.</p>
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
