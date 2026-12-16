import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { attachmentLimit } from "../src/attachments";
import { Kiros } from "../src/core";
import { git } from "../src/project";
import { serveWeb } from "../src/web";

const png = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aLuoAAAAASUVORK5CYII=",
	"base64",
);

function project() {
	const root = mkdtempSync(join(tmpdir(), "kiros-att-test-"));
	git(root, "init", "-q", "-b", "main");
	git(root, "config", "user.name", "Operator");
	git(root, "config", "user.email", "operator@localhost");
	git(root, "commit", "--allow-empty", "-qm", "Initial commit");
	return root;
}

test("binary upload is project private, validates paths and types, and survives restart", async () => {
	const root = project();
	const other = project();
	const core = new Kiros(root);
	const foreign = new Kiros(other);
	const { server } = serveWeb(core);
	try {
		const url = new URL("/attachment", server.url);
		url.searchParams.set("name", "sample.png");
		const upload = (origin: string) =>
			fetch(url, {
				method: "POST",
				headers: { origin, "content-type": "application/octet-stream" },
				body: png,
			});
		expect((await upload("https://example.test")).status).toBe(400);
		const response = await upload(server.url.origin);
		expect(response.status).toBe(200);
		const file = await response.json();
		const path = core.attachments.file(file);
		expect(path.startsWith(join(realpathSync(root), ".git", "kiros-core"))).toBe(true);
		expect(readFileSync(path)).toEqual(png);
		expect(statSync(path).mode & 0o777).toBe(0o600);
		expect(git(root, "status", "--porcelain")).toBe("");
		expect(() => foreign.attachments.get(file.id)).toThrow(
			"Unknown attachment",
		);
		expect(() => core.attachments.save("../sample.png", png)).toThrow("name");
		expect(() =>
			core.attachments.save("sample.png", Buffer.from("fake")),
		).toThrow("Choose");
		expect(() =>
			core.attachments.save("sample.svg", Buffer.from("<svg/>")),
		).toThrow("Choose");
		expect(() =>
			core.attachments.save("requirements.md", Buffer.from([255])),
		).toThrow("UTF-8");
		expect(() =>
			core.attachments.save("sample.png", new Uint8Array(attachmentLimit + 1)),
		).toThrow("5 MiB");
		const second = new Kiros(root);
		try {
			expect(
				readFileSync(second.attachments.file(second.attachments.get(file.id))),
			).toEqual(png);
		} finally {
			second.close();
		}
		const download = new URL("/attachment", server.url);
		download.searchParams.set("id", file.id);
		const fetched = await fetch(download);
		expect(fetched.headers.get("content-disposition")).toStartWith(
			"attachment;",
		);
		expect(Buffer.from(await fetched.arrayBuffer())).toEqual(png);
		expect(
			(await fetch(download, { headers: { "sec-fetch-site": "cross-site" } }))
				.status,
		).toBe(400);
	} finally {
		server.stop(true);
		core.close();
		foreign.close();
		for (const repo of [root, other])
			rmSync(repo, { recursive: true, force: true });
	}
});
