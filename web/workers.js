import { esc, icon } from "./ui.js";

function displayName(name) {
	if (name === "codex") return "Codex";
	if (name === "claude") return "Claude";
	return name;
}
function statusLabel(status) {
	if (status === "done") return "Turn finished";
	return status.charAt(0).toUpperCase() + status.slice(1);
}
export function workersPanel({ sessions, available }) {
	const rows = sessions.map((s) => {
		const working = s.status === "working";
		let action = "";
		if (s.terminal)
			action = `<button class="btn" data-action="worker" data-id="${esc(s.key)}" aria-label="View terminal for ${esc(displayName(s.name))}">View terminal</button>`;
		else if (s.provider === "web" && /^https?:\/\//i.test(s.address))
			action = `<a class="btn" href="${esc(s.address)}" target="_blank" rel="noopener noreferrer">Open session</a>`;
		if (s.role === "Owner")
			action = `<div class="worker-actions"><button class="btn" data-action="ask-worker">Ask Question</button>${action}</div>`;
		const address = s.provider === "web" ? s.provider : s.address;
		return `<li>${icon(working ? "circle-notch" : "terminal", working ? "tone-running spin" : "")}
			<div><b>${esc(displayName(s.name))}</b><small>${s.role} · ${esc(statusLabel(s.status))}${address ? ` · ${esc(address)}` : ""}</small></div>${action}</li>`;
	});
	return `<section class="workers-panel" aria-label="Workers"><div class="asideTitle"><h2>Workers</h2><small>${sessions.length} ${sessions.length === 1 ? "session" : "sessions"}</small></div>
		${rows.length ? `<ul>${rows.join("")}</ul>` : '<p class="fine">No agent or worker attached.</p>'}
		${available ? "" : '<p class="fine">Herdr is unavailable. Reconnecting…</p>'}</section>`;
}

export async function openWorkerTerminal(
	session,
	id,
	{ api, modal, openDialog },
) {
	const fields = modal.querySelector("#fields");
	fields.hidden = false;
	fields.innerHTML = `<p class="terminal-meta" role="status">Connecting…</p>
		<pre hidden class="worker-output" tabindex="0" aria-label="Terminal output"></pre>
		<div class="live-terminal" hidden></div><div class="terminal-actions"><button type="button" class="btn" data-open-herdr>${icon("terminal")}Open in Herdr</button><button type="button" class="btn" data-close>Close</button></div>`;
	const params = { id, session: session.key };
	const output = fields.querySelector("pre");
	const meta = fields.querySelector(".terminal-meta");
	const open = fields.querySelector("[data-open-herdr]");
	const close = fields.querySelector("[data-close]");
	openDialog(
		displayName(session.name),
		"terminal",
		`${session.role} · ${session.address}`,
	);
	modal.querySelector("footer").hidden = true;
	close.onclick = () => modal.close();
	close.focus();
	open.onclick = async () => {
		open.disabled = true;
		try {
			await api("web.openWorker", params);
			open.textContent = "Opened in Herdr";
		} catch (error) {
			const alert = modal.querySelector("#formError");
			if (output.isConnected && modal.open) {
				alert.textContent = error.message;
				alert.hidden = false;
			}
		} finally {
			open.disabled = false;
		}
	};
	const panel = fields.querySelector(".live-terminal");
	if (session.status === "finished") {
		meta.textContent = "Session finished · Final output";
		output.hidden = false;
		try {
			const result = await api("web.workerScreen", params);
			output.textContent = result.text || "No output.";
			output.scrollTop = output.scrollHeight;
		} catch (error) {
			meta.textContent = error.message;
		}
		return;
	}
	try {
		const [{ Terminal }, { FitAddon }] = await Promise.all([
			import("./xterm.js"),
			import("./fit.js"),
		]);
		if (!output.isConnected || !modal.open) return;

		panel.hidden = false;
		const terminal = new Terminal({
			fontSize: 14,
			theme: { background: "#101216" },
			scrollback: 5000,
		});
		const fit = new FitAddon();
		terminal.loadAddon(fit);
		terminal.open(panel);
		fit.fit();
		const query = new URLSearchParams({
			...params,
			address: session.address,
		});
		const socket = new WebSocket(`ws://${location.host}/terminal?${query}`);
		socket.binaryType = "arraybuffer";
		const resize = () => {
			if (socket.readyState === 1)
				socket.send(`${terminal.cols},${terminal.rows}`);
		};
		const observer = new ResizeObserver(() => fit.fit());
		observer.observe(panel);
		terminal.onResize(resize);
		const encoder = new TextEncoder();
		terminal.onData((data) => {
			if (socket.readyState === 1) socket.send(encoder.encode(data));
		});

		socket.onmessage = (event) => terminal.write(new Uint8Array(event.data));
		socket.onopen = () => {
			resize();
			terminal.focus();

			modal.querySelector("#description").textContent =
				`${session.role} · ${session.address} · Live terminal`;
			meta.textContent = "Input goes directly to Herdr. Close to detach.";
		};
		socket.onclose = () => {
			meta.textContent = "Disconnected. Reopen the terminal to connect again.";
			terminal.options.disableStdin = true;
		};
		modal.addEventListener(
			"close",
			() => {
				observer.disconnect();
				socket.onmessage = null;
				socket.onclose = null;
				socket.close();
				terminal.dispose();
			},
			{ once: true },
		);
	} catch (error) {
		meta.textContent = error.message;
	}
}
