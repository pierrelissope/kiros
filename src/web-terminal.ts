import type { WebSocketHandler } from "bun";

type Attachment = { address: string; child?: Bun.Subprocess };

export const terminalSocket: WebSocketHandler<Attachment> = {
	idleTimeout: 0,
	maxPayloadLength: 1024 * 1024,
	closeOnBackpressureLimit: true,
	open(ws) {
		try {
			ws.data.child = Bun.spawn(
				["hc", "attach", "--history", "500", "--", ws.data.address],
				{
					terminal: {
						data(_, bytes) {
							ws.sendBinary(bytes);
						},
					},
					onExit() {
						ws.close();
					},
				},
			);
		} catch {
			ws.close(1011, "Could not attach");
		}
	},
	message(ws, message) {
		const terminal = ws.data.child?.terminal;
		if (!terminal || terminal.closed) return;
		if (typeof message !== "string") {
			terminal.write(message);
			return;
		}
		if (!/^\d{1,3},\d{1,3}$/.test(message)) return ws.close(1008);
		const [cols, rows] = message.split(",").map(Number);
		if (cols && rows) terminal.resize(cols, rows);
	},
	close(ws) {
		const child = ws.data.child;
		child?.terminal?.close();
		child?.kill();
	},
};
