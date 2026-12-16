import { esc } from "./ui.js";

const params = new URLSearchParams(location.search);
const id = params.get("objective");
const result = Number(params.get("number"));
const nav = document.querySelector("#reader-nav");
const status = document.querySelector("#reader-status");
const panel = document.querySelector("#conversation");
const artifact = document.querySelector("#artifact");
const history = [];

async function api(method, options = {}) {
	const response = await fetch("/api", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ method, params: { id, ...options } }),
	});
	const data = await response.json();
	if (!response.ok) throw Error(data.error);
	return data;
}

async function setup() {
	const [objective, review, prior, rounds] = await Promise.all([
		api("objective.get"),
		api("result.get", { number: result }),
		api("feedback.list"),
		api("review.list"),
	]);
	if (!review.htmlPath) throw Error("This review has no HTML artifact.");
	const latest = objective.results.at(-1)?.number === result;
	const current = prior.find((entry) => entry.result === result);
	let draft = current ?? { revision: 0, answered: "", changes: "", later: "" };
	const round = rounds.find((entry) => entry.result === result);
	const previous = prior.find((entry) => entry.result === review.followUpOf);
	const next =
		objective.followUp?.review === result && objective.followUp.answer;
	const readPath = (number) =>
		`/read?objective=${encodeURIComponent(id)}&number=${number}`;
	nav.innerHTML = `
		<a class="btn" href="/#objective/${encodeURIComponent(id)}">Back to objective</a>
		<a class="btn" href="${esc(review.htmlPath)}" target="_blank" rel="noopener noreferrer">Standalone HTML</a>
		<a class="btn" href="${esc(review.htmlPath)}&amp;download=1" download>Download HTML</a>
		<button class="btn" type="button" aria-controls="conversation" aria-expanded="false">Conversation</button>
		<label>Review version <select>${objective.results
			.map(
				(version) =>
					`<option value="${version.number}" ${version.number === result ? "selected" : ""}>${version.number}</option>`,
			)
			.join("")}</select></label>`;
	nav.querySelector("select").onchange = (event) =>
		location.assign(readPath(event.target.value));
	nav.querySelector("button").onclick = (event) => {
		panel.hidden = !panel.hidden;
		event.currentTarget.setAttribute("aria-expanded", String(!panel.hidden));
	};
	artifact.src = review.htmlPath;
	panel.innerHTML = `
		<h2>Private conversation</h2>
		<ul class="reader-transcript" aria-live="polite"></ul>
		<form id="ask"><label>Question<textarea name="question" required maxlength="4000"></textarea></label>
			<button class="btn" ${objective.owner?.session ? "" : "disabled"}>Ask worker</button>
			${objective.owner?.session ? "" : "<p>Connect an owner session to ask questions.</p>"}</form>
		<h2>Review feedback</h2>
		${
			round
				? `<p>Independent review: ${esc(round.verdict ?? "assigned")}</p>
			<p>${esc(round.evidence ?? "")}</p>
			<ul>${round.findings.map((item) => `<li>${esc(item.severity)} · ${esc(item.text)} · ${esc(item.evidence)}</li>`).join("")}</ul>
			${round.response ? `<p>Owner response: ${esc(round.response)}</p>` : ""}`
				: ""
		}
		${previous?.submitted ? `<p>Responds to <a href="${readPath(previous.result)}">review ${previous.result}</a>.</p>` : ""}
		${next ? `<p><a href="${readPath(next)}">Read response in review ${next}</a>.</p>` : ""}
		<form id="feedback">
			<label>Answered questions<textarea name="answered" maxlength="16000">${esc(draft.answered)}</textarea></label>
			<label>Requested changes<textarea name="changes" maxlength="16000">${esc(draft.changes)}</textarea></label>
			<label>Optional future work<textarea name="later" maxlength="16000">${esc(draft.later)}</textarea></label>
			<div><button class="btn" type="submit" value="save">Save draft</button>
				<button class="btn primary" type="submit" value="submit">Submit feedback</button></div>
		</form>`;
	const ask = panel.querySelector("#ask");
	ask.onsubmit = async (event) => {
		event.preventDefault();
		const question = ask.elements.question.value.trim();
		const button = event.submitter;
		if (!question) return;
		button.disabled = true;
		try {
			const decision = objective.inbox.find(
				(item) => item.kind === "decision" && item.status === "pending",
			);
			const { answer } = await api("web.clarify", {
				owner: objective.owner.token,
				question,
				history: history.slice(-10),
				...(decision && { ref: decision.ref, revision: decision.revision }),
			});
			history.push(question, answer);
			for (const text of [question, answer]) {
				const line = document.createElement("li");
				line.textContent = text;
				panel.querySelector(".reader-transcript").append(line);
			}
			ask.reset();
		} catch (error) {
			status.textContent = error.message;
		} finally {
			button.disabled = false;
		}
	};
	const feedback = panel.querySelector("#feedback");
	const updateForm = () => {
		for (const field of feedback.querySelectorAll("textarea"))
			field.readOnly = !!draft.submitted || !latest;
		for (const button of feedback.querySelectorAll("button"))
			button.disabled = !!draft.submitted || !latest;
	};
	updateForm();
	status.textContent = draft.submitted ? "Feedback submitted." : "";
	feedback.onsubmit = async (event) => {
		event.preventDefault();
		event.submitter.disabled = true;
		try {
			draft = await api("feedback.save", {
				...Object.fromEntries(new FormData(feedback)),
				result,
				revision: draft.revision,
			});
			if (event.submitter.value === "submit") {
				draft = await api("feedback.submit", {
					result,
					revision: draft.revision,
				});
				status.textContent =
					draft.followUp?.dispatch === "pending"
						? "Feedback submitted. The correction is waiting for its worker."
						: "Feedback submitted.";
			} else status.textContent = "Draft saved.";
		} catch (error) {
			status.textContent = error.message;
		} finally {
			updateForm();
		}
	};
}

setup().catch((error) => {
	status.textContent = error.message;
});
