import { join } from "node:path";
import type { Kiros, Request } from "./core";

// Isolate calls that can wait on a worker, Git, or verification from the server loop.
export async function runApi(root: string, call: Request) {
	const cli = import.meta.path.includes("/$bunfs/")
		? []
		: [join(import.meta.dir, "cli.ts")];
	const env = { ...process.env };
	delete env.HC_TERMINAL_ID;
	delete env.CODEX_THREAD_ID;
	const proc = Bun.spawn([process.execPath, ...cli, "api"], {
		cwd: root,
		env,
		stdin: new Blob([JSON.stringify(call)]),
		stdout: "pipe",
		stderr: "pipe",
	});
	const [out, err, status] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	if (status) throw Error(err.trim());
	return out;
}

// Local clients share the API over a socket in the repository's private state directory.
export function serve(core: Kiros) {
	core.enablePullRequestRefresh();
	const unix = join(core.state, "api.sock");
	const server = Bun.serve({
		unix,
		async fetch(request, server) {
			if (request.method !== "POST" || new URL(request.url).pathname !== "/api")
				return new Response("POST /api", { status: 404 });
			try {
				const call = (await request.json()) as Request;
				if (
					call.method === "objective.stop" ||
					call.method === "objective.requeue" ||
					call.method === "objective.delete" ||
					call.method === "objective.finish" ||
					call.method === "inbox.resolve" ||
					call.method === "result.publish" ||
					call.method === "result.merge"
				) {
					server.timeout(request, 0);
					const out = await runApi(core.root, call);
					return new Response(out, {
						headers: { "Content-Type": "application/json" },
					});
				}
				return Response.json(core.call(call));
			} catch (error) {
				return Response.json(
					{ error: error instanceof Error ? error.message : String(error) },
					{ status: 400 },
				);
			}
		},
	});
	return { unix, server };
}
