const socket = process.argv[2];
if (!socket) throw Error("Usage: bun queue-viewer.ts /path/to/api.sock");

const viewer = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		if (request.method !== "GET" || new URL(request.url).pathname !== "/")
			return new Response("Not found", { status: 404 });

		try {
			const response = await fetch("http://localhost/api", {
				unix: socket,
				method: "POST",
				body: JSON.stringify({ method: "objective.list" }),
			});
			if (!response.ok) throw Error(await response.text());
			const objectives: {
				title?: string;
				intent: string;
				status: string;
				deliverables: string[];
			}[] = await response.json();
			const rows = objectives.map(
				({ title, intent, status, deliverables }) =>
					`<tr><td>${Bun.escapeHTML(title ?? intent)}</td><td>${Bun.escapeHTML(status)}</td><td>${Bun.escapeHTML(deliverables.join(", ") || "Open")}</td></tr>`,
			);
			return new Response(
				`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Kiros queue</title>
<style>body{font:1rem/1.5 system-ui;margin:2rem auto;max-width:48rem;padding:0 1rem}th,td{text-align:left;padding:.4rem .7rem;border-bottom:1px solid #ccc}</style>
<h1>Objective queue</h1>${rows.length ? `<table><thead><tr><th>Objective</th><th>Status</th><th>Deliverables</th></tr></thead><tbody>${rows.join("")}</tbody></table>` : "<p>No objectives queued yet.</p>"}</html>`,
				{
					headers: {
						"Content-Type": "text/html; charset=utf-8",
						"Cache-Control": "no-store",
					},
				},
			);
		} catch {
			return new Response(
				"Queue unavailable. Check that kiros serve is running and the socket path is correct.",
				{ status: 503 },
			);
		}
	},
});
console.log(viewer.url.href);
