import { type Attachments, attachmentLimit } from "./attachments";

export async function boundedBody(request: Request, limit: number) {
	if (Number(request.headers.get("content-length")) > limit)
		throw Error("Request exceeds the upload limit.");
	const reader = request.body?.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	if (reader) {
		while (true) {
			const { value, done } = await reader.read();
			if (done) break;
			size += value.length;
			if (size > limit) {
				await reader.cancel();
				throw Error("Request exceeds the upload limit.");
			}
			chunks.push(value);
		}
	}
	return Buffer.concat(chunks, size);
}

export async function serveAttachment(
	request: Request,
	url: URL,
	origin: string,
	store: Attachments,
	headers: Record<string, string>,
) {
	const site = request.headers.get("sec-fetch-site");
	if (site && site !== "same-origin")
		throw Error("Use the project Web page to access attachments.");
	if (request.method === "GET") {
		const file = store.get(url.searchParams.get("id"));
		return new Response(Bun.file(store.file(file)), {
			headers: {
				...headers,
				"Content-Type": file.mime,
				"Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
			},
		});
	}
	if (
		request.method !== "POST" ||
		request.headers.get("origin") !== origin ||
		request.headers.get("content-type") !== "application/octet-stream"
	)
		throw Error("Use a same-origin binary upload.");
	const name = url.searchParams.get("name");
	if (!name) throw Error("Provide an attachment name.");
	const file = store.save(name, await boundedBody(request, attachmentLimit));
	return Response.json(file, { headers });
}
