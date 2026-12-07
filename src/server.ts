import { join } from "node:path";
import type { Kiros, Request } from "./core";

// Local clients share the API over a socket in the repository's private state directory.
export function serve(core: Kiros) {
	const unix = join(core.state, "api.sock");
	const server = Bun.serve({
		unix,
		async fetch(request) {
			if (request.method !== "POST" || new URL(request.url).pathname !== "/api")
				return new Response("POST /api", { status: 404 });
			try {
				return Response.json(core.call((await request.json()) as Request));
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
